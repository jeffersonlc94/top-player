import { test, expect } from "@playwright/test";

for (const [kind, menu] of [["movie", "▣ Filmes"], ["series", "▤ Séries"]] as const) {
  test(`${kind}: Direita no fim da linha desce sem saltar para o cabeçalho`, async ({ page }) => {
    await page.addInitScript(() => { (window as any).tizen = {}; });
    await page.goto("/");
    await expect(page.locator(".app-sidebar")).toBeVisible();
    await page.evaluate(async (kind) => {
      const { db } = await import("/src/database/db.ts" as string);
      const { useStore } = await import("/src/app/store.ts" as string);
      await db.sources.put({ id: "right-edge", name: "Teste", type: "direct", enabled: true,
        updated: Date.now(), interval: 0, kind, url: "https://media.example/video.mp4" });
      await db.media.bulkPut(Array.from({ length: 41 }, (_, index) => ({
        id: `right-edge:${index}`, sourceId: "right-edge", externalId: String(index),
        title: `Título ${String(index).padStart(2, "0")}`, kind, category: "Teste", added: index,
      })));
      await useStore.getState().load();
    }, kind);
    await page.getByRole("button", { name: menu, exact: true }).click();
    const cards = page.locator(".catalog-screen .cards .card");
    await expect(cards).toHaveCount(36);
    const columns = await page.locator(".catalog-screen .cards").evaluate((grid) =>
      getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length);
    await cards.nth(columns - 1).focus();
    await page.keyboard.press("ArrowRight");
    await expect(cards.nth(columns)).toBeFocused();
    await cards.nth(35).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Próxima →", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Próxima →", exact: true })).toBeFocused();
  });
}
