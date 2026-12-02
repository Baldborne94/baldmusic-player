import type { Song } from "../src/lib/subsonic";
import { fileSong } from "../src/test/fakeNavidrome";
import { expect as base, test } from "./fixtures";

// WebGL senza scheda video (SwiftShader) è lento, e più lento ancora con più prove insieme su
// un server con pochi processori, come quello di GitHub: lì un fotogramma può metterci mezzo
// secondo, e il negozio (che a ogni fotogramma fa al massimo 50 ms di passi) cammina e mostra
// le etichette più piano. Le prove del negozio vanno una dopo l'altra, con più tempo.
const expect = base.configure({ timeout: 20_000 });

// Il Negozio in 3D: si prova quello che fa (corsie, disco sotto il mirino, prenderlo, suonarlo),
// con la tastiera; il disegno lo fa WebGL e qui si controlla solo che parta senza errori.

/**
 * Otto album di quattro artisti, due brani l'uno, in due cartelle (due raccolte), più un brano
 * sparso di un artista di cui non c'è nessun album (come quelli scaricati in una raccolta).
 */
function library(): Song[] {
  const artists = ["Avril", "Blur", "Coldplay", "Daft Punk"];
  const loose = fileSong("z1", "Pop", "Zombie", { artist: "Zed", artistId: "arz", album: "Zombie", albumId: "alz", year: 2020, track: 1, coverArt: "alz" });
  return [...albums(artists), loose];
}

function albums(artists: string[]): Song[] {
  return artists.flatMap((artist, a) =>
    [1, 2].flatMap((n) =>
      [1, 2].map((t) =>
        fileSong(`s${a}${n}${t}`, a < 2 ? "Rock" : "Pop", `${artist} ${n}-${t}`, { artist, artistId: `ar${a}`, album: `${artist} vol. ${n}`, albumId: `al${a}${n}`, year: 2000 + n, track: t, coverArt: `al${a}${n}` }),
      ),
    ),
  );
}

/** Un secondo di silenzio in WAV: il lettore ha qualcosa da suonare. */
function silence(): Buffer {
  const rate = 8000;
  const data = Buffer.alloc(rate, 128);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test.describe("Negozio", () => {
  test.describe.configure({ mode: "default", timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    const cors = { "access-control-allow-origin": "*" };
    await page.route("**/rest/stream**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", headers: cors, body: silence() }));
    await page.route("https://lrclib.net/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: "[]" }));
  });

  test("dal menu si entra nel negozio: una corsia per reparto", async ({ page, navidrome, login }) => {
    await navidrome({ songs: library() });
    await login("#/");
    await page.locator(".side__link", { hasText: "Negozio" }).click();
    await expect(page.locator(".shop__canvas")).toBeVisible();
    await expect(page.locator(".shop__intro")).toContainText("Il negozio");
    // Le raccolte nate dalle cartelle, gli artisti con un album, gli album e, in fondo, chi ha solo
    // brani sparsi; nessuna playlist, quindi niente corsia.
    await expect(page.locator(".shop__aisle")).toHaveText(["Raccolte", "Artisti", "Album", "Altri artisti"]);
    // Il 3D è partito: la tela ha una grandezza e WebGL non ha dato errori (li conta la prova).
    const box = await page.locator(".shop__canvas").boundingBox();
    expect(box!.width).toBeGreaterThan(800);
    await page.locator(".shop__exit").click();
    await expect(page.locator(".shop")).toHaveCount(0);
  });

  test("«Album» porta allo scaffale: il disco sotto il mirino si prende, si apre e suona", async ({ page, navidrome, login }) => {
    await navidrome({ songs: library() });
    await login("#/shop");
    await page.locator(".shop__aisle", { hasText: "Album" }).click();
    // Davanti alla seconda colonna, all'altezza degli occhi: il sesto album (per artista e anno).
    const label = page.locator(".shop__label");
    await expect(label).toContainText("Coldplay vol. 2");
    await expect(label).toContainText("Coldplay · 2002");

    await page.keyboard.press("e");
    const panel = page.locator(".shop__panel");
    await expect(panel.locator("h2")).toHaveText("Coldplay vol. 2");
    await expect(panel.locator(".shop__tracks li")).toHaveCount(2);
    await expect(panel.locator(".shop__tracks li").first()).toContainText("Coldplay 2-1");
    // In mano non si cammina: il mirino e l'etichetta spariscono.
    await expect(label).toHaveCount(0);

    await panel.locator(".shop__tracks button").nth(1).click();
    await expect(page.locator(".bar__song .bar__title")).toHaveText("Coldplay 2-2");
    await expect(panel.locator(".shop__tracks button.is-current")).toContainText("Coldplay 2-2");

    // Esc lo rimette a posto e si torna a guardare lo scaffale.
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(label).toContainText("Coldplay vol. 2");
  });

  test("«Cerca nel negozio» porta davanti al disco, anche tra gli altri artisti", async ({ page, navidrome, login }) => {
    await navidrome({ songs: library() });
    await login("#/shop");
    const search = page.getByLabel("Cerca nel negozio");
    await expect(page.locator(".shop__canvas")).toBeVisible();
    // «/» porta alla ricerca del negozio, come nel resto del sito.
    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await search.fill("zed");
    // Scrivendo non si cammina (la D di «zed» non è un passo di lato).
    const found = page.locator(".shop__found button");
    await expect(found).toHaveCount(1);
    await expect(found).toContainText("Zed");
    await expect(found).toContainText("Altri artisti");
    await search.press("Enter");
    await expect(page.locator(".shop__label")).toContainText("Zed");
    await expect(page.locator(".shop__aisle.is-active")).toHaveText("Altri artisti");
    await expect(search).toHaveValue("");
    // Si prende: un artista coi suoi brani.
    await page.keyboard.press("e");
    await expect(page.locator(".shop__panel .shop__kind")).toHaveText("Artista");
    await expect(page.locator(".shop__tracks li")).toHaveText([/Zombie/]);
    await page.keyboard.press("Escape");

    // Un disco in un'altra corsia, scelto col clic; e un nome che non c'è.
    await search.fill("vol. 1");
    await expect(found).toHaveCount(4);
    await found.nth(1).click();
    await expect(page.locator(".shop__label")).toContainText("Blur vol. 1");
    await expect(page.locator(".shop__aisle.is-active")).toHaveText("Album");
    await search.fill("qwerty");
    await expect(page.locator(".shop__found")).toContainText("Nel negozio non c'è");
  });

  test("una raccolta dallo scaffale; camminando si cambia disco, e S e le frecce non toccano il lettore", async ({ page, navidrome, login }) => {
    await navidrome({ songs: library() });
    await login("#/shop");
    await page.locator(".shop__aisle", { hasText: "Raccolte" }).click();
    // Due raccolte, una sopra l'altra: all'altezza degli occhi la seconda.
    const label = page.locator(".shop__label");
    await expect(label).toContainText("Rock");
    await expect(label).toContainText("Raccolta · 8 brani");
    await page.keyboard.press("Enter");
    const panel = page.locator(".shop__panel");
    await expect(panel.locator("h2")).toHaveText("Rock");
    await expect(panel.locator(".shop__kind")).toHaveText("Raccolta");
    await expect(panel.locator(".shop__tracks li")).toHaveCount(8);
    await panel.locator(".shop__play").click();
    await expect(page.locator(".bar__song .bar__title")).toHaveText("Avril 1-1");
    // «Rimetti a posto» riprende anche il mouse per guardarsi intorno: Esc lo libera (qui lo fa la prova).
    await panel.locator(".shop__back").click();
    await expect(panel).toHaveCount(0);
    await page.evaluate(() => document.exitPointerLock());

    // Di lato lungo la corsia (D, verso il fondo): oltre la prima colonna lo scaffale è vuoto.
    await page.keyboard.down("d");
    await expect(label).toHaveCount(0);
    await page.keyboard.up("d");
    // Nel negozio S è «indietro», non il casuale del lettore; fuori torna la scorciatoia.
    const shuffle = page.locator(".bar button[aria-label='Casuale']");
    await page.keyboard.press("s");
    await page.keyboard.press("ArrowLeft");
    await expect(shuffle).toHaveAttribute("aria-pressed", "false");
    await page.locator(".shop__exit").click();
    await expect(page.locator(".shop")).toHaveCount(0);
    await page.keyboard.press("s");
    await expect(shuffle).toHaveAttribute("aria-pressed", "true");
  });
});
