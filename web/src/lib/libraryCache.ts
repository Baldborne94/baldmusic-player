import { getClient } from "./session";
import type { Playlist, Song, SubsonicClient } from "./subsonic";

// Solo metadati. Non usare dati scaduti per decidere scritture sul server.
type Snapshot = { playlists: Playlist[]; likedSongs: Song[] };
const key = (c: SubsonicClient, kind: string) =>
  "baldmusic.cache.v1." + kind + "." + JSON.stringify([c.creds.url, c.creds.user]);

function read(c: SubsonicClient, kind: string) {
  try {
    const raw = localStorage.getItem(key(c, kind));
    if (!raw) return;
    const item = JSON.parse(raw);
    const age = Date.now() - item.at;
    if (age >= 0 && (age < 15 * 60_000 || (kind === "summary" && globalThis.navigator?.onLine === false))) return item;
  } catch { /* archiviazione non disponibile */ }
}

function write(c: SubsonicClient, kind: string, value: object) {
  try {
    const raw = JSON.stringify({ at: Date.now(), ...value });
    if (raw.length <= 1_500_000) localStorage.setItem(key(c, kind), raw);
    else localStorage.removeItem(key(c, kind));
  } catch { /* la cache è facoltativa */ }
}

export function clearCache(c: SubsonicClient) {
  for (const kind of ["summary", "songs"]) {
    try { localStorage.removeItem(key(c, kind)); } catch { /* storage bloccato */ }
  }
}

export function summary(c: SubsonicClient): Snapshot | undefined {
  const item = read(c, "summary");
  if (Array.isArray(item?.playlists) && Array.isArray(item.likedSongs)
      && [...item.playlists, ...item.likedSongs].every(x => typeof x?.id === "string"))
    return item;
}

export function saveSummary(c: SubsonicClient, value: Snapshot) {
  write(c, "summary", value);
}

export async function catalog(c: SubsonicClient, automatic: boolean): Promise<Song[]> {
  if (!automatic) {
    clearCache(c);
    return c.allSongs();
  }
  const status = await c.scanStatus().catch(() => undefined);
  const stamp = status?.lastScan;
  if (!stamp || !(Date.parse(stamp) > 0) || !status.count) return c.allSongs();
  const cached = read(c, "songs");
  if (cached?.stamp === stamp && Array.isArray(cached.songs) && cached.songs.length === status.count
      && cached.songs.every((s: Song) => typeof s?.id === "string" && typeof s.title === "string"))
    return cached.songs;
  const songs = await c.allSongs();
  if (getClient() === c && songs.length === status.count) write(c, "songs", { stamp, songs });
  return songs;
}
