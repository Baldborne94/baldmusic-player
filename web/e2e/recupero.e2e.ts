import { expect, test } from "./fixtures";
import { folderSongs } from "../src/test/fakeNavidrome";

// PCM mono a 8 kHz, 20 secondi di silenzio. Firefox decodifica l'audio reale.
function silence() {
  const wav = Buffer.alloc(44 + 20 * 16000);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

for (const failures of [1, 4]) {
  test(failures === 1 ? "riparte dopo il primo errore" : "Riproduci funziona esauriti i tentativi", async ({ page, login, navidrome, pageErrors }) => {
    await page.route("https://lrclib.net/**", route => route.fulfill({
      json: [], headers: { "Access-Control-Allow-Origin": "*" },
    }));
    const songs = folderSongs("Rete", 2, "t");
    const server = await navidrome({ songs });
    server.playQueue = { current: songs[0].id, position: 0, entry: songs };
    await login("#/settings");
    let attempts = 0;
    await page.route("**/rest/stream*", route => {
      const id = new URL(route.request().url()).searchParams.get("id");
      if (id === songs[0].id && ++attempts <= failures) return route.abort();
      return route.fulfill({ contentType: "audio/wav", body: silence(), headers: { "Access-Control-Allow-Origin": "*" } });
    });
    await page.getByText("Riprendi dal server", { exact: true }).click();
    if (failures === 4) {
      await expect.poll(() => attempts, { timeout: 15000 }).toBe(4);
      await page.locator('button[aria-label="Riproduci"]:visible').first().click();
    }
    await expect.poll(() => attempts).toBe(failures + 1);
    await expect(page.getByText("0:02", { exact: true }).first()).toBeVisible();
    // Chromium omette l'URL nell'errore console di route.abort().
    for (let i = 0; i < failures; i++) {
      const error = pageErrors.findIndex(e => e === "console: Failed to load resource: net::ERR_FAILED" ||
        (e.includes("/rest/stream") && e.includes("CORS request did not succeed")));
      if (error >= 0) pageErrors.splice(error, 1);
    }
  });
}
