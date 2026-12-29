import { expect, test } from "./fixtures";

for (const theme of ["pop", "dark"]) {
  test("lettore da tastiera con testo al 200% e movimento ridotto · " + theme, async ({ page, navidrome, login }) => {
    await navidrome();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 768, height: 900 });
    await page.route("https://lrclib.net/**", route => route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { syncedLyrics: "[00:00.00]Prima riga\n[00:10.00]Seconda riga" },
    }));
    await login("#/settings", {
      "baldmusic.tema": theme,
      "baldmusic.coda.http://nd.test|b": JSON.stringify({
        index: 0, position: 0, songs: [{ id: "a", title: "Esempio", artist: "Prova", duration: 123 }],
      }),
    });
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    const opener = page.getByRole("button", { name: "Apri il player" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveCSS("animation-name", "none");
    await expect(dialog.getByRole("slider")).toHaveAttribute("aria-valuetext", "0:00 di 2:03");
    await dialog.getByRole("button", { name: "Testo", exact: true }).press("Enter");
    const line = dialog.getByRole("button", { name: "Seconda riga" });
    const contrast = await line.evaluate(button => {
      const luminance = (color: string) => {
        const [r, g, b] = color.match(/\d+/g)!.slice(0, 3).map(v => {
          const c = Number(v) / 255;
          return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
        });
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const foreground = luminance(getComputedStyle(button).color);
      // Fondo più chiaro possibile sotto il velo scuro, oppure giallo del tema pop.
      const veil = getComputedStyle(button.closest(".full__lyrics")!).backgroundColor;
      const gray = Math.ceil(255 * (1 - parseFloat(veil.split(",")[3] || "0")));
      const background = document.documentElement.dataset.theme === "dark"
        ? luminance([gray, gray, gray].join(",")) : luminance(getComputedStyle(button.closest("dialog")!).backgroundColor);
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await line.focus();
    await expect(line).toHaveCSS("outline-style", "solid");
    await line.press("Space");
    await expect(dialog.getByRole("slider")).toHaveAttribute("aria-valuetext", "0:10 di 2:03");
    await expect(line).toHaveAttribute("aria-current", "true");
    await dialog.getByRole("button", { name: "Ripeti: disattivato" }).press("Enter");
    await expect(dialog.getByRole("button", { name: "Ripeti: tutta la coda" })).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
  });
}
