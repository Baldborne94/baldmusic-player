import { describe, expect, it } from "vitest";
import { collectionComment } from "./collections";
import { OTHER_COLLECTIONS, SHOP, aisleAt, aisleSpot, caseHue, entrance, findItems, folderGroup, groupCollections, layoutShop, look, nearSlots, pick, shelfLetter, shopSections, slotSpot, step, walkable, type ShopItem, type ShopSection } from "./shop";
import type { Album, Artist, Playlist } from "./subsonic";

const album = (id: string, name: string, artist: string, year = 2000, extra: Partial<Album> = {}): Album => ({ id, name, artist, year, songCount: 10, coverArt: `al-${id}`, ...extra });

function items(n: number, prefix = "x"): ShopItem[] {
  return Array.from({ length: n }, (_, i) => ({ key: `album/${prefix}${i}`, kind: "album" as const, id: `${prefix}${i}`, title: `Disco ${i}`, subtitle: "", letter: String.fromCharCode(65 + (Math.floor((i * 26) / n) % 26)) }));
}
// Le raccolte di prova sono sciolte (nessun gruppo nel nome), come cartelle senza «Genere - ».
const section = (id: ShopSection["id"], n: number): ShopSection => ({ id, title: id, items: id === "collections" ? items(n, id).map((i) => ({ ...i, letter: OTHER_COLLECTIONS })) : items(n, id) });

describe("cosa c'è nel negozio", () => {
  const playlists: Playlist[] = [
    { id: "p2", name: "Viaggio", songCount: 1 },
    { id: "c2", name: "Rock", songCount: 30, comment: collectionComment("Rock") },
    { id: "c1", name: "Disney Italia", songCount: 12, comment: collectionComment("Disney Italia") },
  ];
  const artists: Artist[] = [
    { id: "a2", name: "The Beatles", albumCount: 3 },
    { id: "a1", name: "Avril Lavigne", albumCount: 1, coverArt: "ar-a1" },
  ];
  const albums: Album[] = [
    album("3", "Let Go", "Avril Lavigne", 2002),
    album("1", "Revolver", "The Beatles", 1966),
    album("2", "Abbey Road", "The Beatles", 2019, { originalReleaseDate: { year: 1969 } }),
    album("4", "Singolo", "Avril Lavigne", 2003, { releaseTypes: ["Single"] }),
    album("5", "Uno solo", "Zucchero", 1990, { songCount: 1 }),
  ];

  it("raccolte, playlist, artisti e album veri, ognuno nel suo reparto e in ordine", () => {
    const sections = shopSections({ playlists, artists, albums });
    expect(sections.map((s) => s.title)).toEqual(["Raccolte", "Playlist", "Artisti", "Album"]);
    expect(sections[0].items.map((i) => i.title)).toEqual(["Disney Italia", "Rock"]);
    expect(sections[0].items[0]).toMatchObject({ key: "playlist/c1", kind: "collection", subtitle: "Raccolta · 12 brani" });
    expect(sections[1].items.map((i) => [i.title, i.subtitle])).toEqual([["Viaggio", "Playlist · 1 brano"]]);
    // Senza «The» davanti, e la copertina dell'artista anche quando Navidrome non la dice.
    expect(sections[2].items.map((i) => [i.title, i.letter, i.cover])).toEqual([["Avril Lavigne", "A", "ar-a1"], ["The Beatles", "B", "ar-a2"]]);
    // Per artista e poi per anno della prima uscita; singoli e dischi di cui c'è un brano solo restano fuori.
    expect(sections[3].items.map((i) => i.title)).toEqual(["Let Go", "Revolver", "Abbey Road"]);
    expect(sections[3].items[2]).toMatchObject({ key: "album/2", subtitle: "The Beatles · 1969", letter: "B", cover: "al-2" });
  });

  it("le raccolte stanno per gruppo, come dicono i nomi delle cartelle; in fondo le altre", () => {
    expect(["Metal - Symphonic", "Colonne sonore – Hans Zimmer", "Linkin Park", "Sum 41", "A-ha", "Mix -", " Mix - Pop "].map(folderGroup)).toEqual(["Metal", "Colonne sonore", null, null, null, null, "Mix"]);
    const folders = ["Linkin Park", "Mix - Pop", "Metal - Symphonic", "Horror playlist", "metal - Power", "Mix - Anni 90", "Limp Bizkit", "Solo - Uno"];
    const order = groupCollections(folders.map((name) => ({ name }))).map((g) => [g.group, g.item.name]);
    expect(order).toEqual([
      // «metal» e «Metal» sono lo stesso gruppo; un prefisso con una cartella sola non fa gruppo.
      ["metal", "metal - Power"],
      ["metal", "Metal - Symphonic"],
      ["Mix", "Mix - Anni 90"],
      ["Mix", "Mix - Pop"],
      [OTHER_COLLECTIONS, "Horror playlist"],
      [OTHER_COLLECTIONS, "Limp Bizkit"],
      [OTHER_COLLECTIONS, "Linkin Park"],
      [OTHER_COLLECTIONS, "Solo - Uno"],
    ]);

    // Nel negozio: quell'ordine sugli scaffali, e un cartellino dove comincia ogni gruppo.
    const lists: Playlist[] = folders.map((name, i) => ({ id: `c${i}`, name, songCount: 3, comment: collectionComment(name) }));
    const [collections] = shopSections({ playlists: lists, artists: [], albums: [] });
    expect(collections.items.map((i) => i.title)).toEqual(order.map((o) => o[1]));
    const shop = layoutShop([collections]);
    // Ogni gruppo comincia in cima a una colonna sua, col cartello sopra: metal, Mix, le altre.
    expect(shop.marks.map((m) => m.letter)).toEqual(["metal", "Mix", OTHER_COLLECTIONS]);
    const where = (title: string) => shop.slots.find((slot) => shop.items[slot.item].title === title)!;
    expect(where("Metal - Symphonic")).toMatchObject({ col: 0, row: 1 });
    expect(where("Mix - Anni 90")).toMatchObject({ col: 1, row: 0 });
    expect(where("Horror playlist")).toMatchObject({ col: 2, row: 0 });
    expect(where("Solo - Uno")).toMatchObject({ col: 2, row: 3 });
    // Le caselle rimaste vuote sotto un gruppo non si prendono; «Vai a» guarda comunque un disco.
    const gap = { ...slotSpot(shop, where("Metal - Symphonic").item), pitch: -0.6 };
    expect(pick(shop, gap)).toBe(-1);
    expect(shop.items[shop.slots[pick(shop, aisleSpot(shop, 0))].item].title).toBe("Mix - Pop");
    // Senza gruppi (cartelle tutte sciolte) niente cartellini.
    const plain = shopSections({ playlists: [{ id: "a", name: "Rock", comment: collectionComment("Rock") }, { id: "b", name: "Pop", comment: collectionComment("Pop") }], artists: [], albums: [] });
    expect(plain[0].items.map((i) => i.title)).toEqual(["Pop", "Rock"]);
    expect(layoutShop(plain).marks).toEqual([]);
  });

  it("gli artisti di cui hai solo brani sparsi stanno in fondo, in «Altri artisti»", () => {
    // Una libreria fatta di raccolte: un artista per ogni brano scaricato, pochi con un album vero.
    const many: Artist[] = [
      { id: "a1", name: "Avril Lavigne", albumCount: 2 },
      { id: "x1", name: "Floor Jansen", albumCount: 1 },
      { id: "a2", name: "The Beatles", albumCount: 1 },
      { id: "x2", name: "Zed", albumCount: 1 },
    ];
    const discs: Album[] = [
      album("1", "Let Go", "Avril Lavigne", 2002, { artistId: "a1" }),
      album("2", "Complicated", "Avril Lavigne", 2001, { artistId: "a1", songCount: 1 }),
      album("3", "Revolver", "The Beatles", 1966, { artistId: "a2" }),
      album("4", "Fire", "Floor Jansen", 2022, { artistId: "x1", songCount: 1 }),
      album("5", "Zed", "Zed", 2020, { artistId: "x2", releaseTypes: ["Single"] }),
    ];
    const sections = shopSections({ playlists: [], artists: many, albums: discs });
    expect(sections.map((s) => [s.title, s.items.map((i) => i.title)])).toEqual([
      ["Artisti", ["Avril Lavigne", "The Beatles"]],
      ["Album", ["Let Go", "Revolver"]],
      ["Altri artisti", ["Floor Jansen", "Zed"]],
    ]);
    // Senza foto dell'artista (Navidrome manda una stella) si usa la copertina di un suo disco:
    // prima un album vero, anche se un singolo è più vecchio.
    expect(sections[0].items[0]).toMatchObject({ cover: "ar-a1", altCover: "al-1" });
    expect(sections[2].items[0]).toMatchObject({ kind: "artist", altCover: "al-4" });
    // Gli «altri artisti» hanno le loro lettere sugli scaffali, come gli artisti.
    expect(layoutShop(sections).marks.map((m) => m.letter)).toContain("F–Z");
  });

  it("se nessun artista ha un album vero stanno tutti in «Artisti»", () => {
    const sections = shopSections({ playlists: [], artists: [{ id: "x1", name: "Floor Jansen" }], albums: [album("4", "Fire", "Floor Jansen", 2022, { artistId: "x1", songCount: 1 })] });
    expect(sections.map((s) => s.title)).toEqual(["Artisti"]);
  });

  it("i reparti vuoti non ci sono", () => {
    expect(shopSections({ playlists: [], artists: [], albums: [album("1", "Revolver", "The Beatles")] }).map((s) => s.id)).toEqual(["albums"]);
    expect(shopSections({ playlists: [], artists: [], albums: [] })).toEqual([]);
  });

  it("la lettera dello scaffale: senza accenti e articoli, il resto sotto #", () => {
    expect(["Édith Piaf", "the Who", "  zucchero", "883", "¡Forward, Russia!", ""].map(shelfLetter)).toEqual(["E", "W", "Z", "#", "#", "#"]);
  });
});

describe("gli scaffali", () => {
  it("ogni reparto ha le sue corsie, e nessun disco sta nello stesso posto di un altro", () => {
    const layout = layoutShop([section("collections", 5), section("albums", 500)]);
    // 500 album: 26 colonne per scaffale, 208 dischi per corsia → 3 corsie, più una per le raccolte.
    expect(layout.cols).toBe(SHOP.maxCols);
    expect(layout.aisles.map((a) => [a.section, a.count])).toEqual([["collections", 5], ["albums", 208], ["albums", 208], ["albums", 84]]);
    expect(layout.slots).toHaveLength(505);
    expect(new Set(layout.slots.map((s) => `${s.aisle}/${s.side}/${s.col}/${s.row}`)).size).toBe(505);
    expect(layout.slots.every((s, i) => s.item === i)).toBe(true);
    // Le corsie non si sovrappongono e stanno dentro il negozio.
    expect(layout.aisles[1].x - layout.aisles[0].x).toBeCloseTo(layout.pitch);
    expect(layout.width).toBeCloseTo(4 * layout.pitch);
  });

  it("i cartelli dicono il reparto e, se ha più corsie, le lettere di ognuna", () => {
    const layout = layoutShop([section("collections", 5), section("albums", 500)]);
    expect(layout.aisles.map((a) => a.label)).toEqual(["collections", "albums · A–K", "albums · K–V", "albums · V–Z"]);
  });

  it("una libreria piccola ha scaffali corti", () => {
    const layout = layoutShop([section("albums", 20)]);
    expect(layout.cols).toBe(SHOP.minCols);
    expect(layout.aisles).toHaveLength(1);
    expect(layout.shelfEnd - layout.shelfStart).toBeCloseTo(SHOP.minCols * SHOP.colPitch + 2 * SHOP.endPad);
  });

  it("prima lo scaffale a sinistra entrando, dall'alto e da davanti; poi l'altro tornando indietro", () => {
    const layout = layoutShop([section("albums", 2 * SHOP.minCols * SHOP.rows)]);
    const perSide = SHOP.minCols * SHOP.rows;
    const [first, second, fifth] = [layout.slots[0], layout.slots[1], layout.slots[4]];
    expect(first).toMatchObject({ side: 1, col: 0, row: 0 });
    expect(second).toMatchObject({ side: 1, col: 0, row: 1 });
    expect(fifth).toMatchObject({ side: 1, col: 1, row: 0 });
    // In alto il primo, sotto il secondo; la colonna dopo è più in fondo.
    expect(first.y).toBeGreaterThan(second.y);
    expect(fifth.z).toBeGreaterThan(first.z);
    expect(first.x).toBeGreaterThan(layout.aisles[0].x);
    // Il secondo scaffale comincia in fondo e torna verso l'ingresso.
    expect(layout.slots[perSide]).toMatchObject({ side: -1, col: SHOP.minCols - 1, row: 0 });
    expect(layout.slots[2 * perSide - 1]).toMatchObject({ side: -1, col: 0, row: SHOP.rows - 1 });
    expect(layout.slots[perSide].x).toBeLessThan(layout.aisles[0].x);
  });

  it("un cartellino dove comincia ogni lettera, tra artisti e album", () => {
    const names = ["Abba", "Avril", "Beatles", "Blur", "Coldplay"].map((n, i): ShopItem => ({ key: `artist/${i}`, kind: "artist", id: `${i}`, title: n, subtitle: "", letter: n[0] }));
    // Tre raccolte sciolte (nessun gruppo): niente cartellini per loro.
    const loose = items(3).map((i) => ({ ...i, letter: OTHER_COLLECTIONS }));
    const layout = layoutShop([{ id: "collections", title: "Raccolte", items: loose }, { id: "artists", title: "Artisti", items: names }]);
    // Abba, Avril, Beatles e Blur stanno nella prima colonna: un cartellino solo, «A–B».
    expect(layout.marks.map((m) => [m.letter, m.aisle])).toEqual([["A–B", 1], ["C", 1]]);
    const c = layout.slots.find((s) => layout.items[s.item].title === "Coldplay")!;
    expect(layout.marks[1]).toMatchObject({ x: c.x, z: c.z, side: c.side });
    expect(c.col).toBe(1);
  });

  it("senza dischi il negozio è vuoto ma si sta in piedi", () => {
    const layout = layoutShop([]);
    expect(layout.slots).toEqual([]);
    expect(walkable(layout, entrance(layout).x, entrance(layout).z)).toBe(true);
  });
});

describe("camminare", () => {
  const layout = layoutShop([section("collections", 5), section("albums", 500)]);
  const inAisle = { x: layout.aisles[1].x, z: layout.shelfStart + 2, yaw: 0, pitch: 0 };

  it("si entra davanti alla prima corsia e si cammina dove si guarda", () => {
    const start = entrance(layout);
    expect(walkable(layout, start.x, start.z)).toBe(true);
    const ahead = step(layout, start, 1, 0, 1);
    expect(ahead.z - start.z).toBeCloseTo(SHOP.walk);
    expect(ahead.x).toBeCloseTo(start.x);
    // Di corsa si va più lontano; in diagonale non più veloci che dritti.
    expect(step(layout, start, 1, 0, 0.5, true).z - start.z).toBeCloseTo(SHOP.run / 2);
    const diagonal = step(layout, { ...start, x: layout.width / 2 }, 1, 1, 0.1);
    expect(Math.hypot(diagonal.x - layout.width / 2, diagonal.z - start.z)).toBeCloseTo(SHOP.walk * 0.1);
  });

  it("guardando il fondo del negozio la destra è verso −x", () => {
    const right = step(layout, entrance(layout), 0, 1, 0.1);
    expect(right.x).toBeLessThan(entrance(layout).x);
    // Girati a sinistra di un quarto (yaw +90°) si guarda verso +x.
    expect(step(layout, { ...entrance(layout), yaw: Math.PI / 2 }, 1, 0, 0.1).x).toBeGreaterThan(entrance(layout).x);
  });

  it("non si entra negli scaffali né nei muri: ci si scivola contro", () => {
    // Dentro la corsia, camminando in diagonale verso lo scaffale: si avanza solo lungo la corsia.
    let p = { ...inAisle, yaw: Math.PI / 4 };
    for (let i = 0; i < 60; i++) p = step(layout, p, 1, 0, 0.05);
    expect(p.x).toBeLessThanOrEqual(layout.aisles[1].x + SHOP.aisleWidth / 2 - SHOP.radius + 1e-9);
    expect(p.z).toBeGreaterThan(inAisle.z + 2);
    // Dritti contro il muro in fondo ci si ferma.
    let q = { ...inAisle };
    for (let i = 0; i < 400; i++) q = step(layout, q, 1, 0, 0.05);
    expect(q.z).toBeLessThanOrEqual(layout.depth - SHOP.radius + 1e-9);
    expect(q.z).toBeGreaterThan(layout.shelfEnd);
    // Dal corridoio davanti non si entra in uno scaffale, tra due corsie.
    const between = (layout.aisles[0].x + layout.aisles[1].x) / 2;
    expect(walkable(layout, between, 1)).toBe(true);
    expect(walkable(layout, between, layout.shelfStart + 1)).toBe(false);
    expect(aisleAt(layout, between)).toBe(-1);
    expect(aisleAt(layout, layout.aisles[2].x + 0.5)).toBe(2);
  });

  it("la testa gira ma non si capovolge", () => {
    expect(look(inAisle, 0.5, 5)).toMatchObject({ yaw: 0.5, pitch: 1.2 });
    expect(look(inAisle, -0.5, -5)).toMatchObject({ yaw: -0.5, pitch: -1.2 });
  });
});

describe("prendere un disco", () => {
  const layout = layoutShop([section("collections", 5), section("albums", 500)]);

  it("«Vai a» porta davanti al primo scaffale della corsia, col mirino su un suo disco", () => {
    const spot = aisleSpot(layout, 1);
    expect(walkable(layout, spot.x, spot.z)).toBe(true);
    const slot = layout.slots[pick(layout, spot)];
    // All'altezza degli occhi c'è il secondo ripiano dall'alto; si arriva davanti alla seconda colonna.
    expect(slot).toMatchObject({ aisle: 1, side: 1, col: 1, row: 1 });
    expect(slot.item).toBe(layout.aisles[1].first + SHOP.rows + 1);
    expect(slot.y).toBeCloseTo(SHOP.eye);
  });

  it("con pochi dischi «Vai a» guarda comunque un disco, mai uno scaffale vuoto", () => {
    // Cinque raccolte: una colonna piena e un disco nella seconda, in alto. Si guarda quello.
    const five = aisleSpot(layout, 0);
    expect(layout.slots[pick(layout, five)]).toMatchObject({ aisle: 0, col: 1, row: 0 });
    expect(five.pitch).toBeGreaterThan(0);
    // Due sole: il secondo della prima colonna, all'altezza degli occhi. Una sola: lei, in alto.
    const two = layoutShop([section("collections", 2), section("albums", 30)]);
    expect(two.slots[pick(two, aisleSpot(two, 0))]).toMatchObject({ col: 0, row: 1 });
    const one = layoutShop([section("collections", 1)]);
    expect(pick(one, aisleSpot(one, 0))).toBe(0);
  });

  it("alzando e abbassando lo sguardo si passa agli altri ripiani, girandosi all'altro scaffale", () => {
    const spot = aisleSpot(layout, 1);
    const up = Math.atan(SHOP.rowPitch / (SHOP.aisleWidth / 2 + SHOP.faceInset));
    expect(layout.slots[pick(layout, look(spot, 0, up))]).toMatchObject({ col: 1, row: 0 });
    expect(layout.slots[pick(layout, look(spot, 0, -up))]).toMatchObject({ col: 1, row: 2 });
    // Girati dall'altra parte: l'altro scaffale, che in questa colonna ha gli ultimi della corsia.
    expect(layout.slots[pick(layout, look(spot, Math.PI, 0))]).toMatchObject({ aisle: 1, side: -1, col: 1, row: 1 });
    // Un passo più in fondo lungo la corsia: la colonna dopo.
    const next = { ...spot, z: spot.z + SHOP.colPitch };
    expect(layout.slots[pick(layout, next)]).toMatchObject({ side: 1, col: 2, row: 1 });
  });

  it("niente da prendere guardando il corridoio, il soffitto, un posto vuoto o da troppo lontano", () => {
    const spot = aisleSpot(layout, 1);
    expect(pick(layout, { ...spot, yaw: 0 })).toBe(-1);
    expect(pick(layout, { ...spot, pitch: 1.2 })).toBe(-1);
    // Le raccolte sono 5: il secondo scaffale della loro corsia è vuoto.
    expect(pick(layout, { ...aisleSpot(layout, 0), yaw: -Math.PI / 2, pitch: 0 })).toBe(-1);
    // Dal corridoio davanti, lo scaffale è lontano più di un braccio.
    expect(pick(layout, { x: layout.aisles[1].x, z: 0.5, yaw: 0.3, pitch: 0 })).toBe(-1);
    // Davanti a uno scaffale di testa, fuori dalle corsie.
    expect(pick(layout, { x: (layout.aisles[0].x + layout.aisles[1].x) / 2, z: 2, yaw: Math.PI / 2, pitch: 0 })).toBe(-1);
  });

  it("«Cerca nel negozio»: prima i nomi che cominciano così, poi le parole, senza badare ad accenti e maiuscole", () => {
    const named = ["Sonata Arctica", "Édith Piaf", "The Edge", "Knowledge", "Edguy"].map((n, i): ShopItem => ({ key: `artist/${i}`, kind: "artist", id: `${i}`, title: n, subtitle: "", letter: n[0] }));
    const shop = layoutShop([{ id: "artists", title: "Artisti", items: named }]);
    const names = (q: string, max?: number) => findItems(shop, q, max).map((slot) => shop.items[slot].title);
    expect(names("ed")).toEqual(["Édith Piaf", "Edguy", "The Edge", "Knowledge"]);
    expect(names("ARCTICA")).toEqual(["Sonata Arctica"]);
    expect(names("ed", 2)).toEqual(["Édith Piaf", "Edguy"]);
    expect(names("  ")).toEqual([]);
    expect(names("zzz")).toEqual([]);
  });

  it("dalla ricerca si arriva davanti al disco, col mirino su di lui, su qualunque scaffale e ripiano", () => {
    for (const slot of [0, 3, layout.aisles[1].first, layout.aisles[1].first + SHOP.maxCols * SHOP.rows + 2, layout.slots.length - 1]) {
      const spot = slotSpot(layout, slot);
      expect(walkable(layout, spot.x, spot.z)).toBe(true);
      expect(pick(layout, spot)).toBe(slot);
    }
    // Un posto che non c'è: si torna all'ingresso.
    expect(slotSpot(layout, 99999)).toEqual(entrance(layout));
  });

  it("le copertine da caricare sono quelle vicine, dalla più vicina, e mai troppe", () => {
    const spot = aisleSpot(layout, 1);
    const near = nearSlots(layout, spot.x, spot.z, 6, 40);
    expect(near).toHaveLength(40);
    const d = (i: number) => Math.hypot(layout.slots[i].x - spot.x, layout.slots[i].z - spot.z);
    expect(d(near[0])).toBeLessThanOrEqual(d(near[39]));
    expect(d(near[39])).toBeLessThanOrEqual(6);
    expect(nearSlots(layout, -100, -100, 6, 40)).toEqual([]);
  });

  it("ogni custodia ha il suo colore, sempre lo stesso", () => {
    expect(caseHue("album/1")).toBe(caseHue("album/1"));
    expect(caseHue("album/1")).not.toBe(caseHue("album/2"));
    expect(caseHue("album/xyz")).toBeGreaterThanOrEqual(0);
    expect(caseHue("album/xyz")).toBeLessThan(360);
  });
});
