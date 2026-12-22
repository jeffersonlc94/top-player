import { test, expect } from "@playwright/test";

for (const [kind, label] of [["movie", "Filmes"], ["series", "Séries"]] as const) {
  test("pesquisa navega até o último resultado de " + label, async ({ page }) => {
    await page.addInitScript(() => {
      const Observer = window.IntersectionObserver;
      window.IntersectionObserver = class extends Observer {
        observe(target: Element) {
          // Exercise loading by remote control even before the sentinel is visible.
          if (!target.matches(".title-search-results > [aria-hidden]")) super.observe(target);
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
        title: (index < 6 ? "Curto " : "Longo ") + index, category: "Teste", added: 0,
      })));
      await useStore.getState().load();
    }, kind);
    await page.getByRole("button", { name: "⌕ Pesquisar", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Pesquisar por título" });
    const pad = page.getByRole("group", { name: "Teclado da pesquisa" });
    const key = (name: string) => pad.getByRole("button", { name, exact: true });
    for (const tab of ["Tudo", "Filmes", "Séries"]) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await page.keyboard.press("ArrowDown");
      await expect(key("a")).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(page.getByRole("button", { name: tab, exact: true })).toBeFocused();
    }
    await page.getByRole("button", { name: label, exact: true }).click();
    await input.fill("Curto");
    const cards = page.locator(".title-search .card");
    await expect(cards).toHaveCount(6);
    await page.getByRole("button", { name: label, exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(key("a")).toBeFocused();
    for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowRight");
    await expect(key("f")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(cards.first()).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(pad.locator(":focus")).toHaveCount(1);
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
    await expect(cards).toHaveCount(82);
    await expect(cards.nth(80)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(cards.last()).toBeFocused();
    await expect(cards.last()).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("ArrowDown");
    await expect(cards.last()).toBeFocused();
  });
}

for (const [section, field] of [["▣ Filmes", "Pesquisar títulos"], ["⌕ Pesquisar", "Pesquisar por título"]] as const) {
  test("teclado lateral mostra resultados ao digitar e ignora acentos em " + field, async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
    await page.evaluate(async () => {
      const { db } = await import("/src/database/db.ts" as string);
      const { useStore } = await import("/src/app/store.ts" as string);
      await db.sources.put({ id: "accents", name: "Teste", type: "direct", enabled: true, kind: "movie",
        url: "https://provider.example/video.mp4", interval: 0, updated: Date.now() });
      await db.media.bulkPut(["Ação Órfã", "Homem-Aranha", "Coração", "Outro título"].map((title, index) => ({
        id: "accent-" + index, sourceId: "accents", externalId: String(index), kind: "movie", title,
        category: "Teste", url: "https://provider.example/" + index + ".mp4", added: 0,
      })));
      await useStore.getState().load();
    });
    await page.getByRole("button", { name: section, exact: true }).click();
    if (section === "▣ Filmes")
      await page.locator(".catalog-categories").getByRole("button", { name: "⌕ Pesquisar", exact: true }).click();
    const pad = page.getByRole("group", { name: "Teclado da pesquisa" });
    const key = (name: string) => pad.getByRole("button", { name, exact: true });
    const input = page.getByRole("textbox", { name: field, exact: true });
    const cards = page.locator(".card");
    for (const letter of "acao") await key(letter).click();
    await key("Espaço").click();
    await key("o").click();
    await expect(input).toHaveValue("acao o");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("Ação Órfã");
    const keyboard = (await pad.boundingBox())!;
    const result = (await cards.boundingBox())!;
    expect(keyboard.x + keyboard.width).toBeLessThan(result.x);
    await expect(key("Limpar")).toBeInViewport({ ratio: 1 });
    await key("Limpar").click();
    await page.keyboard.type("homem aranhax");
    await page.keyboard.press("Backspace");
    await expect(input).toHaveValue("homem aranha");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("Homem-Aranha");
  });
}
