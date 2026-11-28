// Il Negozio: la libreria come un negozio di dischi in 3D, dove cammini tra gli scaffali,
// prendi un disco, lo apri e lo fai suonare (richiesta dell'utente). Qui ci sono solo le
// regole, pure e testate: cosa sta sugli scaffali, dove, come ci si muove e quale disco stai
// guardando. Il disegno sta in `shop/scene.ts` (three.js), la pagina in `views/Shop.tsx`.
//
// Le misure sono in metri. x attraversa le corsie, z entra nel negozio, y sale.
// Guardando verso +z (yaw 0) la destra è −x; yaw cresce girando a sinistra.

import { albumYear, isRealAlbum } from "./albums";
import { folderOf } from "./collections";
import { sortArtists, type Album, type Artist, type Playlist } from "./subsonic";

export type ShopKind = "collection" | "playlist" | "artist" | "album";

/** Un disco sullo scaffale: una raccolta, una playlist, un artista o un album. */
export interface ShopItem {
  /** Unico nel negozio: «album/123». È anche l'ID della pagina e della coda (`from.id`). */
  key: string;
  kind: ShopKind;
  id: string;
  title: string;
  subtitle: string;
  /** L'ID della copertina su Navidrome. */
  cover?: string;
  /** Per un artista: la copertina di un suo disco, se Navidrome non ha la sua foto (manda una stella bianca). */
  altCover?: string;
  /** La lettera sotto cui sta sullo scaffale (A–Z, «#» per il resto). */
  letter: string;
}

export interface ShopSection {
  id: "collections" | "playlists" | "artists" | "albums" | "others";
  title: string;
  items: ShopItem[];
}

const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });
const withoutArticle = (name: string) => name.replace(/^the\s+/i, "");

/** La lettera dello scaffale: senza accenti, maiuscola; cifre e simboli sotto «#». */
export function shelfLetter(name: string): string {
  const first = withoutArticle(name.trim())
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .charAt(0)
    .toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

const count = (n: number | undefined) => (n === 1 ? "1 brano" : `${n ?? 0} brani`);

/** Il cartello delle raccolte che non stanno in nessun gruppo. */
export const OTHER_COLLECTIONS = "Altre";

/**
 * Il gruppo che una cartella dice nel nome: «Metal - Symphonic» → «Metal», «Colonne sonore -
 * Hans Zimmer» → «Colonne sonore». null se il nome non ha questa forma («Linkin Park»).
 */
export function folderGroup(name: string): string | null {
  const m = /^(.+?)\s+[-–]\s+\S/.exec(name.trim());
  return m ? m[1].trim() : null;
}

/**
 * Le raccolte in ordine di scaffale, col loro gruppo: prima i gruppi (almeno due cartelle con
 * lo stesso inizio, «Metal - …», «Mix - …»), uno dopo l'altro in ordine alfabetico; in fondo
 * le altre (le cartelle per artista, quelle sciolte). In alfabetico puro si mescolavano
 * («Limp Bizkit» e «Linkin Park» in mezzo tra «Instrumental…» e «Metal - …»).
 */
export function groupCollections<T extends { name: string }>(collections: T[]): { item: T; group: string }[] {
  const key = (g: string) => g.toLocaleLowerCase("it");
  const sizes = new Map<string, number>();
  for (const c of collections) {
    const g = folderGroup(c.name);
    if (g) sizes.set(key(g), (sizes.get(key(g)) ?? 0) + 1);
  }
  // Il nome del gruppo come lo scrive la prima cartella in ordine alfabetico.
  const names = new Map<string, string>();
  const sorted = [...collections].sort((a, b) => collator.compare(a.name, b.name));
  const grouped = sorted.map((item) => {
    const g = folderGroup(item.name);
    if (!g || (sizes.get(key(g)) ?? 0) < 2) return { item, group: OTHER_COLLECTIONS, last: true };
    if (!names.has(key(g))) names.set(key(g), g);
    return { item, group: names.get(key(g))!, last: false };
  });
  return grouped
    .sort((a, b) => Number(a.last) - Number(b.last) || collator.compare(a.group, b.group) || collator.compare(a.item.name, b.item.name))
    .map(({ item, group }) => ({ item, group }));
}

/**
 * Cosa c'è nel negozio, reparto per reparto: le raccolte (le cartelle), le playlist, gli
 * artisti, gli album veri (i singoli stanno nella pagina dell'artista, come nel resto
 * dell'app) e, in fondo, gli «altri artisti»: quelli di cui hai solo brani sparsi. In una
 * libreria fatta di raccolte sono la gran parte (un artista per ogni brano scaricato) e in
 * mezzo agli altri riempivano corsie intere; se nessun artista ha un album vero stanno tutti
 * in «Artisti». I reparti vuoti non ci sono.
 */
export function shopSections(lib: { playlists: Playlist[]; artists: Artist[]; albums: Album[] }): ShopSection[] {
  const byName = [...lib.playlists].sort((a, b) => collator.compare(a.name, b.name));
  const playlistItem = (p: Playlist, kind: "collection" | "playlist"): ShopItem => ({
    key: `playlist/${p.id}`,
    kind,
    id: p.id,
    title: p.name,
    subtitle: `${kind === "collection" ? "Raccolta" : "Playlist"} · ${count(p.songCount)}`,
    cover: p.coverArt,
    letter: shelfLetter(p.name),
  });
  const byYear = [...lib.albums].sort((a, b) => albumYear(a) - albumYear(b));
  const albums = lib.albums
    .filter(isRealAlbum)
    .sort((a, b) => collator.compare(withoutArticle(a.artist ?? ""), withoutArticle(b.artist ?? "")) || albumYear(a) - albumYear(b) || collator.compare(a.name, b.name));
  // Per ogni artista la copertina di un suo disco (prima un album vero, il più vecchio), se manca la sua foto.
  const coverOf = new Map<string, string>();
  for (const a of [...byYear.filter(isRealAlbum), ...byYear]) if (a.artistId && a.coverArt && !coverOf.has(a.artistId)) coverOf.set(a.artistId, a.coverArt);
  const withAlbums = new Set(albums.flatMap((a) => (a.artistId ? [a.artistId] : [])));
  const artistItem = (a: Artist): ShopItem => ({
    key: `artist/${a.id}`,
    kind: "artist",
    id: a.id,
    title: a.name,
    subtitle: a.albumCount === 1 ? "Artista · 1 album" : `Artista · ${a.albumCount ?? 0} album`,
    cover: a.coverArt ?? `ar-${a.id}`,
    altCover: coverOf.get(a.id),
    letter: shelfLetter(a.sortName || a.name),
  });
  const artists = sortArtists(lib.artists);
  const main = artists.filter((a) => withAlbums.has(a.id));
  const sections: ShopSection[] = [
    {
      id: "collections",
      title: "Raccolte",
      // Per gruppo («Metal», «Mix»…): la «lettera» dello scaffale è il nome del gruppo.
      items: groupCollections(byName.filter((p) => folderOf(p) !== null)).map(({ item, group }) => ({ ...playlistItem(item, "collection"), letter: group })),
    },
    { id: "playlists", title: "Playlist", items: byName.filter((p) => folderOf(p) === null).map((p) => playlistItem(p, "playlist")) },
    { id: "artists", title: "Artisti", items: (main.length > 0 ? main : artists).map(artistItem) },
    {
      id: "albums",
      title: "Album",
      items: albums.map((a) => ({
        key: `album/${a.id}`,
        kind: "album" as const,
        id: a.id,
        title: a.name,
        subtitle: [a.artist, albumYear(a) || null].filter(Boolean).join(" · "),
        cover: a.coverArt,
        letter: shelfLetter(a.artist ?? a.name),
      })),
    },
    { id: "others", title: "Altri artisti", items: main.length > 0 ? artists.filter((a) => !withAlbums.has(a.id)).map(artistItem) : [] },
  ];
  return sections.filter((s) => s.items.length > 0);
}

// --- Gli scaffali --------------------------------------------------------

/** Le misure del negozio. */
export const SHOP = {
  /** Lato di una custodia (più grande di un CD vero: si deve leggere la copertina camminando). */
  caseSize: 0.34,
  colPitch: 0.4,
  rowPitch: 0.45,
  rows: 4,
  /** Altezza del centro del ripiano più basso. */
  firstRowY: 0.6,
  /** Altezza degli occhi: quella del terzo ripiano dal basso, così lo guardi dritto. */
  eye: 1.5,
  aisleWidth: 2.6,
  /** Profondità di uno scaffale (due, schiena contro schiena, tra una corsia e l'altra). */
  shelfDepth: 0.36,
  /** Quanto stanno dentro lo scaffale le custodie, dal bordo della corsia. */
  faceInset: 0.12,
  /** Lo spazio prima e dopo le custodie, in testa e in fondo a uno scaffale. */
  endPad: 0.3,
  hall: 4,
  backHall: 3,
  height: 3.2,
  minCols: 8,
  maxCols: 26,
  /** Quanto resta lontano dai muri e dagli scaffali chi cammina. */
  radius: 0.32,
  /** Fin dove arriva la mano. */
  reach: 3.2,
  walk: 3.2,
  run: 6.5,
} as const;

/** Un posto sullo scaffale, col disco che ci sta. */
export interface Slot {
  /** L'indice del disco in [ShopLayout.items]. */
  item: number;
  aisle: number;
  /** Lo scaffale: 1 = lato +x (a sinistra entrando), −1 = lato −x. */
  side: 1 | -1;
  /** La colonna lungo lo scaffale, da davanti (0) a in fondo. */
  col: number;
  /** Il ripiano, dall'alto (0). */
  row: number;
  x: number;
  y: number;
  z: number;
}

export interface Aisle {
  index: number;
  /** Il centro della corsia. */
  x: number;
  section: ShopSection["id"];
  /** Il cartello: «Album · A–C». */
  label: string;
  /** Il primo posto della corsia in [ShopLayout.slots] e quanti sono. */
  first: number;
  count: number;
}

/** Il cartellino di una lettera (o di un gruppo di raccolte) sopra la colonna dove comincia; «A–B» o «Metal · Mix» se lì ne cominciano più d'uno. */
export interface LetterMark {
  letter: string;
  aisle: number;
  side: 1 | -1;
  x: number;
  z: number;
}

export interface ShopLayout {
  items: ShopItem[];
  slots: Slot[];
  aisles: Aisle[];
  marks: LetterMark[];
  /** Il posto che sta in una casella dello scaffale ([cell]); le caselle vuote non ci sono. */
  grid: Map<number, number>;
  /** Colonne per scaffale. */
  cols: number;
  width: number;
  depth: number;
  /** Dove cominciano e finiscono gli scaffali lungo z. */
  shelfStart: number;
  shelfEnd: number;
  /** Da una corsia alla successiva. */
  pitch: number;
}

const rowY = (row: number) => SHOP.firstRowY + (SHOP.rows - 1 - row) * SHOP.rowPitch;

/** La chiave di una casella: corsia, scaffale, colonna (da davanti) e ripiano (dall'alto). */
const cell = (cols: number, aisle: number, side: 1 | -1, col: number, row: number) => ((aisle * 2 + (side === 1 ? 0 : 1)) * cols + col) * SHOP.rows + row;

/**
 * Mette i reparti sugli scaffali. Ogni reparto comincia in una corsia sua; in una corsia si
 * riempie prima lo scaffale a sinistra entrando (lato +x, da davanti a in fondo) e poi l'altro
 * tornando indietro, colonna per colonna dall'alto: così, guardando uno scaffale, l'ordine va
 * sempre da sinistra a destra, e facendo il giro della corsia lo si segue tutto. Tra le
 * raccolte ogni gruppo («Metal», «Mix»…) comincia in cima a una colonna nuova, col suo cartello.
 * Le corsie sono lunghe quanto serve al reparto più grande (tra [SHOP.minCols] e [SHOP.maxCols] colonne).
 */
export function layoutShop(sections: ShopSection[]): ShopLayout {
  const perCol = SHOP.rows;
  const largest = Math.max(0, ...sections.map((s) => s.items.length));
  const cols = Math.min(SHOP.maxCols, Math.max(SHOP.minCols, Math.ceil(largest / (2 * perCol))));
  const capacity = 2 * cols * perCol;
  const pitch = SHOP.aisleWidth + 2 * SHOP.shelfDepth;
  const shelfStart = SHOP.hall;
  const shelfEnd = shelfStart + 2 * SHOP.endPad + cols * SHOP.colPitch;

  const items: ShopItem[] = [];
  const slots: Slot[] = [];
  const aisles: Aisle[] = [];
  const marks: LetterMark[] = [];
  const grid = new Map<number, number>();
  for (const section of sections) {
    // I cartellini: le lettere tra artisti e album, i gruppi tra le raccolte (se ce ne sono).
    const grouped = section.id === "collections";
    const lettered = grouped ? section.items.some((i) => i.letter !== section.items[0].letter) : section.id !== "playlists";
    const firstAisle = aisles.length;
    let lastLetter = "";
    let aisle: Aisle | null = null;
    // La casella dove va il prossimo disco, contando lungo il giro della corsia.
    let k = 0;
    section.items.forEach((item, n) => {
      // Un gruppo di raccolte comincia in cima a una colonna.
      if (grouped && lettered && n > 0 && item.letter !== section.items[n - 1].letter && k % perCol !== 0) k += perCol - (k % perCol);
      if (!aisle || k >= capacity) {
        aisle = { index: aisles.length, x: SHOP.shelfDepth + SHOP.aisleWidth / 2 + aisles.length * pitch, section: section.id, label: section.title, first: slots.length, count: 0 };
        aisles.push(aisle);
        k = 0;
      }
      const side: 1 | -1 = k < cols * perCol ? 1 : -1;
      const onSide = side === 1 ? k : k - cols * perCol;
      const along = Math.floor(onSide / perCol);
      // Il secondo scaffale si riempie tornando: dal fondo verso l'ingresso.
      const col = side === 1 ? along : cols - 1 - along;
      const row = onSide % perCol;
      const slot: Slot = {
        item: items.length,
        aisle: aisle.index,
        side,
        col,
        row,
        x: aisle.x + side * (SHOP.aisleWidth / 2 + SHOP.faceInset),
        y: rowY(row),
        z: shelfStart + SHOP.endPad + (col + 0.5) * SHOP.colPitch,
      };
      if (lettered && item.letter !== lastLetter) {
        // Più lettere che cominciano nella stessa colonna stanno su un cartellino solo: «A–B».
        const above = marks[marks.length - 1];
        if (above && above.aisle === aisle.index && above.side === side && above.z === slot.z) above.letter = `${above.letter.split("–")[0]}–${item.letter}`;
        else marks.push({ letter: item.letter, aisle: aisle.index, side, x: slot.x, z: slot.z });
        lastLetter = item.letter;
      }
      grid.set(cell(cols, aisle.index, side, col, row), slots.length);
      items.push(item);
      slots.push(slot);
      aisle.count++;
      k++;
    });
    // Un reparto su più corsie: il cartello di ognuna dice da dove a dove arriva.
    if (aisles.length - firstAisle > 1) {
      for (const a of aisles.slice(firstAisle)) {
        const from = items[a.first].letter;
        const to = items[a.first + a.count - 1].letter;
        a.label = `${section.title} · ${from === to ? from : `${from}–${to}`}`;
      }
    }
  }
  return {
    items,
    slots,
    aisles,
    marks,
    grid,
    cols,
    width: Math.max(1, aisles.length) * pitch,
    depth: shelfEnd + SHOP.backHall,
    shelfStart,
    shelfEnd,
    pitch,
  };
}

// --- Camminare -----------------------------------------------------------

export interface Pose {
  x: number;
  z: number;
  /** Dove guardi, in radianti: 0 verso il fondo del negozio (+z), cresce girando a sinistra. */
  yaw: number;
  /** Su (+) e giù (−). */
  pitch: number;
}

/** In piedi qui si può stare: nei due corridoi di testa e nelle corsie, mai dentro uno scaffale. */
export function walkable(layout: ShopLayout, x: number, z: number): boolean {
  const r = SHOP.radius;
  if (x < r || x > layout.width - r || z < r || z > layout.depth - r) return false;
  if (z <= layout.shelfStart - r || z >= layout.shelfEnd + r) return true;
  return layout.aisles.some((a) => Math.abs(x - a.x) <= SHOP.aisleWidth / 2 - r);
}

/**
 * Un passo: [forward] e [strafe] tra −1 e 1 (avanti e a destra), per [dt] secondi. Contro uno
 * scaffale o un muro si scivola lungo l'ostacolo invece di fermarsi.
 */
export function step(layout: ShopLayout, pose: Pose, forward: number, strafe: number, dt: number, running = false): Pose {
  const length = Math.hypot(forward, strafe);
  if (length === 0 || dt <= 0) return pose;
  const speed = ((running ? SHOP.run : SHOP.walk) * dt) / Math.max(1, length);
  const sin = Math.sin(pose.yaw);
  const cos = Math.cos(pose.yaw);
  // Avanti = (sin, cos); destra = (−cos, sin).
  const dx = (sin * forward - cos * strafe) * speed;
  const dz = (cos * forward + sin * strafe) * speed;
  if (walkable(layout, pose.x + dx, pose.z + dz)) return { ...pose, x: pose.x + dx, z: pose.z + dz };
  if (walkable(layout, pose.x + dx, pose.z)) return { ...pose, x: pose.x + dx };
  if (walkable(layout, pose.x, pose.z + dz)) return { ...pose, z: pose.z + dz };
  return pose;
}

/** Girare la testa: [dYaw] verso sinistra, [dPitch] verso l'alto; senza capovolgersi. */
export function look(pose: Pose, dYaw: number, dPitch: number): Pose {
  const limit = 1.2;
  return { ...pose, yaw: pose.yaw + dYaw, pitch: Math.min(limit, Math.max(-limit, pose.pitch + dPitch)) };
}

/** Dove si entra: davanti alla prima corsia, guardando il negozio. */
export function entrance(layout: ShopLayout): Pose {
  return { x: layout.aisles[0]?.x ?? layout.width / 2, z: 1.2, yaw: 0, pitch: 0 };
}

/** Davanti a un disco, col mirino su di lui (da «Vai a» e dalla ricerca). */
export function slotSpot(layout: ShopLayout, slot: number): Pose {
  const s = layout.slots[slot];
  if (!s) return entrance(layout);
  const pitch = Math.atan((s.y - SHOP.eye) / (SHOP.aisleWidth / 2 + SHOP.faceInset));
  return { x: layout.aisles[s.aisle].x, z: s.z, yaw: (s.side * Math.PI) / 2, pitch };
}

/**
 * Davanti all'inizio di una corsia, girati verso il suo primo scaffale (il cartello «Vai a»),
 * col mirino già su un disco: quello all'altezza degli occhi della seconda colonna, così lo
 * scaffale riempie lo sguardo; con pochi dischi quello della prima, e con uno solo si guarda lui.
 */
export function aisleSpot(layout: ShopLayout, aisle: number): Pose {
  const a = layout.aisles[aisle];
  if (!a) return entrance(layout);
  const at = (col: number, row: number) => layout.grid.get(cell(layout.cols, aisle, 1, col, row));
  const col = at(1, 0) !== undefined ? 1 : 0;
  return slotSpot(layout, at(col, 1) ?? at(col, 0) ?? a.first);
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * «Cerca nel negozio»: i dischi il cui nome contiene [query] (maiuscole e accenti non contano),
 * prima quelli che cominciano così, poi quelli con una parola che comincia così, poi gli altri;
 * a parità nell'ordine degli scaffali. Restituisce i posti, al massimo [max].
 */
export function findItems(layout: ShopLayout, query: string, max = 8): number[] {
  const q = plain(query.trim());
  if (!q) return [];
  const found: { slot: number; rank: number }[] = [];
  layout.items.forEach((item, slot) => {
    const title = plain(item.title);
    const at = title.indexOf(q);
    if (at < 0) return;
    found.push({ slot, rank: at === 0 ? 0 : /[\s\-–(]/.test(title[at - 1]) ? 1 : 2 });
  });
  return found
    .sort((a, b) => a.rank - b.rank || a.slot - b.slot)
    .slice(0, max)
    .map((f) => f.slot);
}

/** La corsia in cui ti trovi (o davanti alla quale sei), −1 se sei davanti a uno scaffale. */
export function aisleAt(layout: ShopLayout, x: number): number {
  return layout.aisles.findIndex((a) => Math.abs(x - a.x) <= SHOP.aisleWidth / 2);
}

/**
 * Il disco che stai guardando: quello sotto il mirino, sullo scaffale della tua corsia verso
 * cui sei girato, se ci arrivi con la mano ([SHOP.reach]). −1 se non guardi nessun disco.
 * Restituisce l'indice del posto in [ShopLayout.slots].
 */
export function pick(layout: ShopLayout, pose: Pose): number {
  const aisle = aisleAt(layout, pose.x);
  if (aisle < 0) return -1;
  const cosPitch = Math.cos(pose.pitch);
  const dx = Math.sin(pose.yaw) * cosPitch;
  const dy = Math.sin(pose.pitch);
  const dz = Math.cos(pose.yaw) * cosPitch;
  if (Math.abs(dx) < 1e-6) return -1;
  const side: 1 | -1 = dx > 0 ? 1 : -1;
  const plane = layout.aisles[aisle].x + side * (SHOP.aisleWidth / 2 + SHOP.faceInset);
  const t = (plane - pose.x) / dx;
  if (t <= 0 || t > SHOP.reach) return -1;
  const y = SHOP.eye + dy * t;
  const z = pose.z + dz * t;
  const col = Math.floor((z - layout.shelfStart - SHOP.endPad) / SHOP.colPitch);
  const fromBottom = Math.round((y - SHOP.firstRowY) / SHOP.rowPitch);
  if (col < 0 || col >= layout.cols || fromBottom < 0 || fromBottom >= SHOP.rows) return -1;
  // Un po' di tolleranza attorno alla custodia: prenderla dev'essere facile.
  if (Math.abs(y - (SHOP.firstRowY + fromBottom * SHOP.rowPitch)) > SHOP.rowPitch / 2) return -1;
  return layout.grid.get(cell(layout.cols, aisle, side, col, SHOP.rows - 1 - fromBottom)) ?? -1;
}

/**
 * I posti più vicini, dal più vicino: quelli di cui caricare la copertina (con migliaia di
 * dischi non si possono caricare tutte). Al massimo [max], entro [radius] metri.
 */
export function nearSlots(layout: ShopLayout, x: number, z: number, radius: number, max: number): number[] {
  const near: { i: number; d: number }[] = [];
  const r2 = radius * radius;
  for (let i = 0; i < layout.slots.length; i++) {
    const s = layout.slots[i];
    const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
    if (d <= r2) near.push({ i, d });
  }
  near.sort((a, b) => a.d - b.d);
  return near.slice(0, max).map((n) => n.i);
}

/** Un colore fisso per ogni custodia (finché la copertina non c'è): la tinta, da 0 a 360. */
export function caseHue(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 360;
}
