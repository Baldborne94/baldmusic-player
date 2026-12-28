import { useSyncExternalStore } from "react";
import { replaceCopies, type DuplicateGroup } from "./cleanup";
import { collectionComment, collectionFolders, deletedInStore, deletedStoreComment, DELETED_STORE_NAME, folderOf, isRealPath, planFollow, planSync, type CollectionsState } from "./collections";
import { scanAndWait } from "./scan";
import { catalog, clearCache, saveSummary, summary } from "./libraryCache";
import { getClient, onSessionChange } from "./session";
import type { Playlist, Song, SubsonicClient } from "./subsonic";
import { addRecords, putBack, reconcile, type TrashRecord } from "./trash";

// La "tua musica" sul server: brani preferiti (star di Navidrome) e playlist.
// Stanno su Navidrome, quindi sono le stesse su PC, tablet e (col server) telefono.

/**
 * Raccolte dalle cartelle: "syncing" mentre si allinea, "noRealPath" se Navidrome non manda
 * i percorsi veri dei file (serve "Mostra percorso reale" nel lettore), [missing] le cartelle
 * senza raccolta da decidere tu, [deleted] quelle delle raccolte eliminate (si ricreano a mano).
 */
export interface CollectionsStatus {
  state: "idle" | "syncing" | "ready" | "noRealPath" | "error";
  missing: string[];
  deleted?: string[];
  error?: string;
}

/** «Aggiorna libreria»: Navidrome rilegge la musica ([count] brani letti), poi si riallineano le raccolte. */
export type LibraryScan =
  | { state: "idle" }
  | { state: "scanning"; full: boolean; count: number }
  | { state: "syncing" }
  | { state: "done"; count: number }
  | { state: "error"; error: string };

interface LibraryState {
  scan: LibraryScan;
  liked: Set<string>;
  likedSongs: Song[];
  playlists: Playlist[];
  loaded: boolean;
  stale?: boolean;
  collections: CollectionsStatus;
}

const initial: LibraryState = { scan: { state: "idle" }, liked: new Set(), likedSongs: [], playlists: [], loaded: false, collections: { state: "idle", missing: [] } };
let state = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<LibraryState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useLibrary(): LibraryState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Lo stato di adesso, fuori da React (come getPlayerState). */
export function getLibraryState(): LibraryState {
  return state;
}

let revision = 0;
export async function refreshLibrary(shared?: Promise<Playlist[]>): Promise<void> {
  const c = getClient();
  if (!c) return;
  const ticket = ++revision;
  const [starred, playlists] = await Promise.all([c.starred().catch(() => null), (shared ?? c.playlists()).catch(() => null)]);
  if (getClient() !== c || ticket !== revision) return;
  set({
    liked: starred ? new Set(starred.song.map((s) => s.id)) : state.liked,
    likedSongs: starred ? starred.song : state.likedSongs,
    // L'elenco delle raccolte eliminate è una playlist solo per l'app: non si mostra.
    playlists: playlists ? playlists.filter((p) => deletedInStore(p) === null) : state.playlists,
    loaded: true,
    stale: !starred || !playlists,
  });
  if (starred && playlists) saveSummary(c, { playlists: state.playlists, likedSongs: state.likedSongs });
}

let scanning: Promise<void> | null = null;

/**
 * Aggiorna la libreria: Navidrome rilegge la cartella della musica ([full]: anche i file già
 * letti, dopo Picard), si aspetta che finisca, poi raccolte, preferiti e playlist si allineano.
 * Una sola per volta.
 */
export function updateLibrary(full = false, sleep?: (ms: number) => Promise<void>): Promise<void> {
  if (scanning) return scanning;
  const task = doUpdate(full, sleep).finally(() => { if (scanning === task) scanning = null; });
  return scanning = task;
}

async function doUpdate(full: boolean, sleep?: (ms: number) => Promise<void>): Promise<void> {
  const c = getClient();
  if (!c) return;
  set({ scan: { state: "scanning", full, count: 0 } });
  try {
    const count = await scanAndWait(c, full, (n) => getClient() === c && set({ scan: { state: "scanning", full, count: n } }), sleep);
    if (getClient() !== c) return;
    set({ scan: { state: "syncing" } });
    if (syncing) await syncing;
    if (getClient() !== c) return;
    await syncCollections();
    if (getClient() !== c) return;
    if (state.collections.state === "error") throw new Error(state.collections.error);
    set({ scan: { state: "done", count } });
  } catch (e) {
    if (getClient() !== c) return;
    set({ scan: { state: "error", error: e instanceof Error ? e.message : String(e) } });
  }
}

/** Mi piace / non mi piace più: aggiorna subito l'interfaccia, poi il server. */
export async function toggleLike(song: Song): Promise<void> {
  const c = getClient();
  if (!c) return;
  const was = state.liked.has(song.id);
  const liked = new Set(state.liked);
  if (was) liked.delete(song.id);
  else liked.add(song.id);
  set({
    liked,
    likedSongs: was ? state.likedSongs.filter((s) => s.id !== song.id) : [{ ...song, starred: new Date().toISOString() }, ...state.likedSongs],
  });
  try {
    await c.setStar(song.id, !was);
  } catch {
    await refreshLibrary();
  }
}

export async function createPlaylist(name: string, songs: Song[] = []): Promise<void> {
  await getClient()?.createPlaylist(name, songs.map((s) => s.id));
  await refreshLibrary();
}

export async function addToPlaylist(id: string, songs: Song[]): Promise<void> {
  await getClient()?.updatePlaylist(id, { add: songs.map((s) => s.id) });
  await refreshLibrary();
}

/**
 * Brani trascinati su una playlist: in fondo, solo quelli che non ha già. Dice quanti
 * sono entrati davvero.
 */
export async function addNewToPlaylist(id: string, songs: Song[]): Promise<number> {
  const c = getClient();
  if (!c) return 0;
  const have = new Set(((await c.playlist(id)).entry ?? []).map((s) => s.id));
  const fresh = [...new Set(songs.map((s) => s.id))].filter((x) => !have.has(x));
  await addInChunks(c, id, fresh);
  await refreshLibrary();
  return fresh.length;
}

/** Brani trascinati su "Brani che ti piacciono". Dice quanti non c'erano. */
export async function likeAll(songs: Song[]): Promise<number> {
  const c = getClient();
  if (!c) return 0;
  const fresh = songs.filter((s, i) => !state.liked.has(s.id) && songs.findIndex((x) => x.id === s.id) === i);
  if (fresh.length === 0) return 0;
  set({ liked: new Set([...state.liked, ...fresh.map((s) => s.id)]), likedSongs: [...fresh, ...state.likedSongs] });
  try {
    for (const s of fresh) await c.setStar(s.id, true);
  } finally {
    await refreshLibrary();
  }
  return fresh.length;
}

/** Le playlist che si possono modificare: le proprie (quelle degli altri sono solo da ascoltare). */
export function isMine(p: Playlist): boolean {
  const user = getClient()?.creds.user.toLowerCase();
  return !p.owner || p.owner.toLowerCase() === user;
}

export async function removeFromPlaylist(id: string, index: number): Promise<void> {
  await getClient()?.updatePlaylist(id, { removeIndexes: [index] });
  await refreshLibrary();
}

/** Riscrive i brani di una playlist o raccolta nell'ordine nuovo: nome e commento restano. */
export async function rewritePlaylist(id: string, songIds: string[]): Promise<void> {
  await getClient()?.replacePlaylistSongs(id, songIds);
  await refreshLibrary();
}

/** Toglie più brani in una volta, per posizione. */
export async function removeManyFromPlaylist(id: string, indexes: number[]): Promise<void> {
  await getClient()?.updatePlaylist(id, { removeIndexes: indexes });
  await refreshLibrary();
}

export async function renamePlaylist(id: string, name: string): Promise<void> {
  await getClient()?.updatePlaylist(id, { name });
  await refreshLibrary();
}

export async function deletePlaylist(id: string): Promise<void> {
  const c = getClient();
  if (!c) return;
  const folder = folderOf(state.playlists.find((p) => p.id === id) ?? {});
  await c.deletePlaylist(id);
  // Una raccolta eliminata non si ricrea, nemmeno da un altro browser: si scrive su Navidrome.
  if (folder !== null) await rememberDeleted(c, [folder], []).catch(() => {});
  await refreshLibrary();
}

/** Raccolte (playlist che vengono da una cartella) e playlist normali. */
export const isCollection = (p: Playlist) => folderOf(p) !== null;

// Le cartelle viste all'ultimo allineamento, per creare a mano quelle che mancano.
let lastFolders = new Map<string, string[]>();
// I file che Navidrome vedeva all'ultimo allineamento, per "Brani nel cestino".
let lastPaths: Set<string> | null = null;
// Tutti i brani e la raccolta (cartella) di ognuno, per la radio con mood e stile.
let lastIndex: { songs: Song[]; folderOf: Map<string, string> } | null = null;
let syncing: Promise<void> | null = null;

/** Allinea le raccolte alle cartelle della musica sul server. Una sola volta per volta. */
export function syncCollections(): Promise<void> {
  return beginSync(false);
}

let owner = getClient();
onSessionChange(() => {
  if (owner) clearCache(owner);
  owner = getClient();
  syncing = scanning = null;
  lastIndex = lastPaths = null;
  lastFolders = new Map();
  set({ ...initial, stale: false });
});

export function openLibrary() {
  return beginSync(true);
}

function beginSync(automatic: boolean): Promise<void> {
  if (syncing) return syncing;
  const task = doSync(automatic).finally(() => { if (syncing === task) syncing = null; });
  return syncing = task;
}

async function doSync(automatic: boolean): Promise<void> {
  const c = getClient();
  if (!c) return;
  set({ collections: { ...state.collections, state: "syncing" } });
  lastPaths = null;
  const cached = automatic && summary(c);
  if (cached) set({ stale: true, likedSongs: cached.likedSongs, playlists: cached.playlists, liked: new Set(cached.likedSongs.map(s => s.id)) });
  const lists = c.playlists();
  const refresh = refreshLibrary(lists);
  let changed = false;
  try {
    const [songs, all] = await Promise.all([catalog(c, automatic), lists, refresh]);
    if (getClient() !== c) return;
    lastFolders = collectionFolders(songs);
    const inFolder = new Map<string, string>();
    for (const [folder, ids] of lastFolders) for (const id of ids) inFolder.set(id, folder);
    lastIndex = { songs, folderOf: inFolder };
    lastPaths = new Set(songs.flatMap((s) => (s.path ? [s.path] : [])));
    const deleted = new Set(all.flatMap((p) => deletedInStore(p) ?? []));
    let playlists = all.filter((p) => deletedInStore(p) === null);
    changed = await restoreIntoCollections(c, songs, playlists);
    if (getClient() !== c) return;
    if (lastFolders.size === 0) {
      const fake = songs.length > 0 && !songs.some((s) => s.path && isRealPath(s.path));
      set({ collections: { state: fake ? "noRealPath" : "ready", missing: [] } });
      return;
    }
    const saved = loadState(c);
    const original = playlists;
    playlists = await followMovedFolders(c, songs, playlists, deleted, saved);
    if (getClient() !== c) return;
    const plan = planSync(lastFolders, playlists, saved, deleted);
    changed ||= original !== playlists || !!(plan.create.length || plan.add.length || plan.newlyDeleted.length);
    for (const k of plan.create) await createFromFolder(c, k.folder, k.songIds);
    for (const a of plan.add) {
      const have = new Set((await c.playlist(a.playlistId)).entry?.map((s) => s.id));
      await addInChunks(c, a.playlistId, a.songIds.filter((id) => !have.has(id)));
    }
    if (plan.newlyDeleted.length) await rememberDeleted(c, plan.newlyDeleted, []);
    if (getClient() !== c) return;
    saveState(c, plan.state);
    if (changed) await refreshLibrary();
    if (getClient() !== c) return;
    set({ collections: { state: "ready", missing: plan.missing, deleted: plan.deleted } });
  } catch (e) {
    if (getClient() !== c) return;
    set({ collections: { ...state.collections, state: "error", error: e instanceof Error ? e.message : String(e) } });
  }
}

/**
 * Cartelle rinominate sul PC ([planFollow]): la raccolta vecchia passa alla cartella nuova (stesso
 * ID, nome nuovo se non l'avevi cambiato), invece di restare accanto a una raccolta doppia.
 */
async function followMovedFolders(c: SubsonicClient, songs: Song[], playlists: Playlist[], deleted: Set<string>, saved: CollectionsState | null): Promise<Playlist[]> {
  const orphans = playlists.filter((p) => isMine(p) && folderOf(p) !== null && !lastFolders.has(folderOf(p)!));
  if (orphans.length === 0) return playlists;
  const taken = new Set(playlists.flatMap((p) => folderOf(p) ?? []));
  const byId = new Map(songs.map((s) => [s.id, s]));
  const folders = new Map([...lastFolders].map(([f, ids]) => [f, ids.map((id) => byId.get(id)!)]));
  const withSongs = await Promise.all(
    orphans.map(async (p) => ({ id: p.id, name: p.name, folder: folderOf(p)!, songs: (await c.playlist(p.id)).entry ?? [] })),
  );
  const follows = planFollow(folders, withSongs, taken, deleted);
  if (follows.length === 0) return playlists;
  const known = saved?.known ?? {};
  for (const f of follows) {
    const old = withSongs.find((o) => o.id === f.playlistId)!;
    await c.updatePlaylist(f.playlistId, { comment: collectionComment(f.folder), ...(f.rename ? { name: f.rename } : {}) });
    if (f.newIds.size) await c.replacePlaylistSongs(f.playlistId, f.songIds);
    // I brani della cartella li ha già: da qui in poi entrano solo quelli nuovi.
    known[f.folder] = lastFolders.get(f.folder)!;
    delete known[old.folder];
  }
  if (saved) saveState(c, { ...saved, known });
  else saveState(c, { known, v: 2 });
  // ID nuovi dei file: preferiti e altre playlist passano ai nuovi, come per i doppioni.
  const moved = new Map(follows.flatMap((f) => [...f.newIds]));
  if (moved.size) {
    // Preferiti e playlist di adesso, non quelli di prima dell'allineamento.
    await refreshLibrary();
    if (getClient() !== c) return playlists;
    await moveSongs(c, moved, new Set(follows.map((f) => f.playlistId)));
  }
  return c.playlists().then((ps) => ps.filter((p) => deletedInStore(p) === null));
}

/** Aggiunge e toglie cartelle dall'elenco delle raccolte eliminate su Navidrome. */
async function rememberDeleted(c: SubsonicClient, add: string[], remove: string[]): Promise<void> {
  const store = (await c.playlists()).find((p) => isMine(p) && deletedInStore(p) !== null);
  const before = new Set(store ? deletedInStore(store) : []);
  const after = new Set([...before, ...add].filter((f) => !remove.includes(f)));
  if (after.size === before.size && [...after].every((f) => before.has(f))) return;
  if (store) await c.updatePlaylist(store.id, { comment: deletedStoreComment(after) });
  else if (after.size) {
    const pl = await c.createPlaylist(DELETED_STORE_NAME);
    await c.updatePlaylist(pl.id, { comment: deletedStoreComment(after) });
  }
}

/** Tutti i brani del server e la cartella-raccolta di ognuno, dall'ultimo allineamento (null prima). */
export function libraryIndex(): { songs: Song[]; folderOf: Map<string, string> } | null {
  return lastIndex;
}

/** Crea a mano la raccolta di una cartella (eliminata prima, o da decidere). */
export async function createCollection(folder: string): Promise<void> {
  const c = getClient();
  const ids = lastFolders.get(folder);
  if (!c || !ids) return;
  await createFromFolder(c, folder, ids);
  await rememberDeleted(c, [], [folder]).catch(() => {});
  const saved = loadState(c) ?? { known: {}, v: 2 as const };
  saveState(c, { ...saved, known: { ...saved.known, [folder]: ids }, unsure: (saved.unsure ?? []).filter((f) => f !== folder) });
  const cs = state.collections;
  set({ collections: { ...cs, missing: cs.missing.filter((f) => f !== folder), deleted: (cs.deleted ?? []).filter((f) => f !== folder) } });
  await refreshLibrary();
}

/** «Crea tutte»: le cartelle da decidere diventano raccolte. */
export async function createMissingCollections(): Promise<void> {
  for (const folder of state.collections.missing) await createCollection(folder);
}

/** «Non crearle»: le cartelle da decidere vanno tra le eliminate (si possono ricreare a mano). */
export async function dismissMissingCollections(): Promise<void> {
  const c = getClient();
  const missing = state.collections.missing;
  if (!c || missing.length === 0) return;
  await rememberDeleted(c, missing, []);
  const saved = loadState(c);
  if (saved) saveState(c, { ...saved, unsure: [] });
  const cs = state.collections;
  set({ collections: { ...cs, missing: [], deleted: [...(cs.deleted ?? []), ...missing] } });
}

// Gli ID vanno nell'indirizzo della richiesta: a blocchi, per non farlo troppo lungo.
const CHUNK = 200;

async function createFromFolder(c: SubsonicClient, folder: string, ids: string[]): Promise<void> {
  const pl = await c.createPlaylist(folder, ids.slice(0, CHUNK));
  await c.updatePlaylist(pl.id, { comment: collectionComment(folder) });
  await addInChunks(c, pl.id, ids.slice(CHUNK));
}

async function addInChunks(c: SubsonicClient, playlistId: string, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += CHUNK) await c.updatePlaylist(playlistId, { add: ids.slice(i, i + CHUNK) });
}

// Cosa ricorda questo browser delle cartelle, per server e utente.
const stateKey = (c: SubsonicClient) => `baldmusic.raccolte.${c.creds.url}|${c.creds.user}`;

function loadState(c: SubsonicClient): CollectionsState | null {
  try {
    const raw = localStorage.getItem(stateKey(c));
    return raw ? (JSON.parse(raw) as CollectionsState) : null;
  } catch {
    return null;
  }
}

function saveState(c: SubsonicClient, s: CollectionsState): void {
  try {
    localStorage.setItem(stateKey(c), JSON.stringify(s));
  } catch {
    // ignorato: al prossimo giro le cartelle si confrontano di nuovo da capo
  }
}

/**
 * Prima di buttare i doppioni: le raccolte, le playlist e i preferiti che avevano una copia
 * buttata passano a quella tenuta, nella stessa posizione (come mergeTracks sul telefono).
 */
export async function mergeDuplicates(groups: DuplicateGroup[]): Promise<void> {
  const c = getClient();
  if (!c) return;
  const keptFor = new Map(groups.flatMap((g) => g.others.map((o) => [o.id, g.keep.id] as const)));
  if (keptFor.size === 0) return;
  await moveSongs(c, keptFor);
  await refreshLibrary();
}

/** Le tue playlist e i preferiti passano da un brano all'altro ([keptFor]: vecchio → nuovo), tranne [skip]. */
async function moveSongs(c: SubsonicClient, keptFor: Map<string, string>, skip: Set<string> = new Set()): Promise<void> {
  const mine = state.playlists.filter((p) => isMine(p) && !skip.has(p.id));
  for (const p of mine) {
    const ids = ((await c.playlist(p.id)).entry ?? []).map((s) => s.id);
    if (ids.some((id) => keptFor.has(id))) await c.replacePlaylistSongs(p.id, replaceCopies(ids, keptFor));
  }
  // Più copie col cuore dello stesso brano: alla tenuta lo si mette una volta sola.
  const liked = new Set(state.liked);
  for (const [copy, kept] of keptFor) {
    if (!liked.has(copy) || liked.has(kept)) continue;
    await c.setStar(kept, true);
    liked.add(kept);
  }
}

// File mandati nel Cestino di Windows da questo browser, per server e utente.
const trashKey = (c: SubsonicClient) => `baldmusic.cestino.${c.creds.url}|${c.creds.user}`;

function loadTrashed(c: SubsonicClient): TrashRecord[] {
  try {
    return JSON.parse(localStorage.getItem(trashKey(c)) ?? "[]") as TrashRecord[];
  } catch {
    return [];
  }
}

function saveTrashed(c: SubsonicClient, list: TrashRecord[]): void {
  try {
    localStorage.setItem(trashKey(c), JSON.stringify(list));
  } catch {
    // ignorato: si perde solo l'elenco, i file restano nel Cestino di Windows
  }
}

/** I file mandati nel Cestino da questo browser, i più recenti in cima. */
export function trashedFiles(): TrashRecord[] {
  const c = getClient();
  return c ? loadTrashed(c) : [];
}

/** Ricorda i file dello script per il Cestino; [keptFor] = la copia tenuta di ogni doppione. */
export function rememberTrashed(songs: Song[], keptFor: Map<string, string> = new Map()): void {
  const c = getClient();
  if (!c) return;
  const at = Date.now();
  const added = songs.flatMap((s) => (s.path ? [{ path: s.path, title: s.title, artist: s.artist, keptId: keptFor.get(s.id), at }] : []));
  saveTrashed(c, addRecords(loadTrashed(c), added));
}

/** Toglie dall'elenco (i file restano dove sono). [gone] = segna solo come già nel Cestino. */
export function forgetTrashed(paths: string[], gone = false): void {
  const c = getClient();
  if (!c) return;
  const which = new Set(paths);
  const list = loadTrashed(c);
  saveTrashed(c, gone ? list.map((r) => (which.has(r.path) ? { ...r, gone: true } : r)) : list.filter((r) => !which.has(r.path)));
}

/**
 * Allinea e dice quali file Navidrome vede adesso: chi è tornato rientra nella sua raccolta,
 * gli altri sono ancora nel Cestino (o lo script non è ancora partito).
 */
export async function checkTrash(): Promise<Set<string>> {
  await syncCollections();
  if (lastPaths) return lastPaths;
  const songs = (await getClient()?.allSongs()) ?? [];
  return new Set(songs.flatMap((s) => (s.path ? [s.path] : [])));
}

/**
 * I file ripristinati (dall'app o a mano dal Cestino di Windows) tornano nella raccolta
 * della loro cartella al posto della copia che li aveva sostituiti, come restoreInto sul
 * telefono. Gli altri brani tornati rientrano con l'allineamento delle cartelle.
 */
async function restoreIntoCollections(c: SubsonicClient, songs: Song[], playlists: Playlist[]): Promise<boolean> {
  const saved = loadTrashed(c);
  if (saved.length === 0) return false;
  let changed = false;
  const idOf = new Map(songs.flatMap((s) => (s.path ? [[s.path, s.id] as const] : [])));
  const { records, restored } = reconcile(saved, new Set(idOf.keys()));
  for (const r of restored) {
    const id = idOf.get(r.path)!;
    const folder = [...lastFolders].find(([, ids]) => ids.includes(id))?.[0];
    const pl = folder === undefined ? undefined : playlists.find((p) => folderOf(p) === folder);
    if (!pl || !r.keptId) continue;
    const ids = ((await c.playlist(pl.id)).entry ?? []).map((s) => s.id);
    const next = putBack(ids, id, r.keptId, lastFolders.get(folder!)!);
    if (next) {
      await c.replacePlaylistSongs(pl.id, next);
      changed = true;
    }
  }
  saveTrashed(c, records);
  return changed;
}

/** Ricerche recenti, solo su questo dispositivo. */
const SEARCHES = "baldmusic.searches";

export function recentSearches(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEARCHES) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function rememberSearch(q: string): void {
  const query = q.trim();
  if (query.length < 2) return;
  const list = [query, ...recentSearches().filter((s) => s.toLowerCase() !== query.toLowerCase())].slice(0, 10);
  try {
    localStorage.setItem(SEARCHES, JSON.stringify(list));
  } catch {
    // ignorato
  }
}

export function clearSearches(): void {
  try {
    localStorage.removeItem(SEARCHES);
  } catch {
    // ignorato
  }
}
