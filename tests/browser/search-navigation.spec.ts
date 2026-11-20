import { test, expect } from "@playwright/test";

for (const [kind, label] of [["movie", "Filmes"], ["series", "Séries"]] as const) {
  test("pesquisa navega até o último resultado de " + label, async ({ page }) => {
    await page.addInitScript(() => {
      const Observer = window.IntersectionObserver;
      window.IntersectionObserver = class extends Observer {
        observe(target: Element) {
          // Exercise loading by remote control even before the sentinel is visible.
          if (!target.matches(".title-search > [aria-hidden]")) super.observe(target);
        }
      };
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "⌕ Pesquisar", exact: true })).toBeVisible();
    await page.evaluate(async (kind) => {
      const { db } = await import("/src/database/db.ts" as string);
      const { useStore } = await import("/src/app/store.ts" as string);
      await db.sources.put({ id: "search", name: "Teste", type: "direct", enabled: true,
        url: "https://provider.example/video.mp4", interval: 0, updated: Date.now(), kind });
      await db.media.bulkPut(Array.from({ length: 88 }, (_, index) => ({
        id: "search-" + index, sourceId: "search", externalId: String(index), kind,
        title: (index < 5 ? "Curto " : "Longo ") + index, category: "Teste", added: 0,
      })));
      await useStore.getState().load();
    }, kind);
    await page.getByRole("button", { name: "⌕ Pesquisar", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Pesquisar por título" });
    for (const tab of ["Tudo", "Filmes", "Séries"]) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await page.keyboard.press("ArrowDown");
      await expect(input).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(input).toBeFocused();
    }
    await page.getByRole("button", { name: label, exact: true }).click();
    await input.fill("Curto");
    const cards = page.locator(".title-search .card");
    await expect(cards).toHaveCount(5);
    await page.getByRole("button", { name: label, exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(input).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(cards.first()).toBeFocused();
    await cards.nth(1).focus();
    await page.keyboard.press("ArrowDown");
    await expect(cards.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(cards.last()).toBeFocused();
    const outline = await cards.last().evaluate((element) => {
      const style = getComputedStyle(element, "::after");
      return { border: style.borderTopWidth, zIndex: style.zIndex, content: style.content };
    });
    expect(outline).toEqual({ border: "5px", zIndex: "5", content: '""' });
    await cards.first().focus();
    await page.keyboard.press("ArrowUp");
    await expect(input).toBeFocused();
    await input.fill("Longo");
    await expect(cards).toHaveCount(36);
    await cards.first().focus();
    for (let step = 0; step < 24; step++) await page.keyboard.press("ArrowDown");
    await expect(cards).toHaveCount(83);
    await expect(cards.nth(80)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(cards.last()).toBeFocused();
    await expect(cards.last()).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("ArrowDown");
    await expect(cards.last()).toBeFocused();
  });
}
