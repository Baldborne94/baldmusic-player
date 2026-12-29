import { expect, test } from "./fixtures";

test.use({ hasTouch: true, viewport: { width: 768, height: 1024 } });

const saved = {
  "baldmusic.coda.http://nd.test|b": JSON.stringify({
    index: 0, position: 0,
    songs: [{ id: "a", title: "Primo", duration: 123 }, { id: "b", title: "Secondo", duration: 234 }],
  }),
};

test("tablet: coda e testo raggiungibili, rotazione e schermo diviso", async ({ page, login, navidrome }) => {
  await navidrome();
  await login("#/settings", saved);
  const dialog = page.getByRole("dialog", { name: "In riproduzione" });
  await expect(page.getByTitle("Coda", { exact: true })).toBeInViewport();
  expect(await page.locator(".bar").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByTitle("Coda", { exact: true }).tap();
  await expect(dialog.getByRole("button", { name: "Riproduci Secondo" })).toBeVisible();
  await dialog.getByText("Testo", { exact: true }).tap();
  await expect(dialog.locator(".lyrics")).toBeVisible();
  await dialog.getByText("Copertina").tap();
  for (const [width, height] of [[768,1024], [1024,768], [820,600], [600,800], [375,667], [844,390], [1280,800]]) {
    await page.setViewportSize({ width, height });
    const art = await dialog.locator(".full__art").boundingBox();
    const meta = await dialog.locator(".full__meta").boundingBox();
    expect(art!.height).toBeGreaterThan(64);
    expect(art!.y + art!.height).toBeLessThanOrEqual(meta!.y + 1);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    await expect(dialog.getByRole("button", { name: "Successivo" })).toBeInViewport();
  }
  await dialog.getByText("Testo", { exact: true }).tap();
  await expect(dialog.locator(".full__art")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByTitle("Testo", { exact: true }).tap();
  await expect(dialog.locator(".lyrics")).toBeVisible();
  await dialog.getByLabel("Chiudi").tap();
  await expect(dialog).toHaveCount(0);
});

test("tablet: gesti sulla copertina e chiusura senza svuotare la coda", async ({ page, login, navidrome }) => {
  await navidrome();
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = async () => {}; });
  await login("#/settings", { ...saved, "baldmusic.tema": "dark" });
  await page.getByLabel("Apri il player").filter({ visible: true }).tap();
  const art = page.locator(".full__art");
  const session = await page.context().newCDPSession(page);
  async function swipe(dx: number, dy: number) {
    const box = (await art.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + dy }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  const title = page.locator(".full__meta h2");
  await swipe(-20, 1);
  await swipe(-100, 98);
  await expect(title).toHaveText("Primo");
  await swipe(-120, 4);
  await expect(title).toHaveText("Secondo");
  await swipe(120, 0);
  await expect(title).toHaveText("Primo");
  await swipe(0, 130);
  await expect(art).toHaveCount(0);
  await expect(page.locator(".bar__song .bar__title")).toHaveText("Primo");
});
