import { expect, test } from "./fixtures";

test("Da scoprire cambia pagina, aggiorna gli ascolti e apre la ricerca", async ({ page, navidrome, login }) => {
  const server = await navidrome({ songs: ["Korn", "Rammstein", "Pantera", "Queen", "Tallah"].map((artist, i) => ({
    artist, title: "Test " + i, playCount: 4 - i, id: String(i),
  })) });
  await login("#/stats");
  const section = page.getByRole("region", { name: "Da scoprire" });
  await expect(section.getByRole("article")).toHaveCount(3);
  await expect(section).toContainText("Perché ascolti «Test 0» di Korn");
  await expect(section).toContainText("Overconfidence");
  await section.getByText("Altri consigli").click();
  await expect(section.getByRole("article")).toHaveCount(1);
  await expect(section).toContainText("The Warning");
  server.songs[4].playCount = 1;
  await section.getByText("Aggiorna dagli ascolti sul server").click();
  await section.getByRole("link", { name: "Cerca Nonpoint nella libreria" }).click();
  await expect(page).toHaveURL(/#\/search\?q=Nonpoint$/);
});

test("Da scoprire senza ascolti su schermo stretto", async ({ page, navidrome, login }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await navidrome();
  await login("#/stats");
  await expect(page.getByText(/Ancora nessuna affinità/)).toBeVisible();
  await expect(page.getByText("Altri consigli")).toHaveCount(0);
});
