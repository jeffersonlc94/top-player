import { test, expect } from "@playwright/test";

test("atualizar lista mostra a tela inicial, bloqueia Voltar e recarrega após salvar", async ({ page }) => {
  let finish!: () => void;
  const response = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("https://provider.example/update.m3u", async (route) => {
    await response;
    await route.fulfill({ body: '#EXTM3U\n#EXTINF:-1 group-title="Filmes",Filme atualizado\nhttps://provider.example/movie.mp4\n',
      headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("/");
  await expect(page.locator(".app-sidebar")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "updating", name: "Minha lista", type: "m3u",
      url: "https://provider.example/update.m3u", enabled: true, updated: Date.now(),
      interval: 0, kind: "movie", allowHttp: false });
    await db.media.put({ id: "updating:old", sourceId: "updating", externalId: "old",
      title: "Filme anterior", kind: "movie", category: "Filmes", added: 1 });
    await useStore.getState().load();
    (window as any).beforeCatalogReload = true;
  });
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  const warning = page.getByRole("dialog", { name: "Atualizar lista IPTV?" });
  await expect(warning).toContainText("pode demorar alguns minutos");
  await expect(page.locator(".startup-screen")).toHaveCount(0);
  await warning.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.locator(".startup-screen")).toHaveCount(0);
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await warning.getByRole("button", { name: "Atualizar agora", exact: true }).click();
  await expect(page.locator(".startup-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atualizando lista IPTV" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
  await expect(page.locator(".startup-progress")).toContainText("0%");
  await expect(page.locator(".app-sidebar,.player,.card")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".startup-screen")).toBeVisible();
  const reload = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
  finish();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "100");
  await reload;
  await expect(page.locator(".app-sidebar")).toBeVisible();
  expect(await page.evaluate(() => (window as any).beforeCatalogReload)).toBeUndefined();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card").filter({ hasText: "Filme atualizado" })).toHaveCount(1);
  await expect(page.locator(".card").filter({ hasText: "Filme anterior" })).toHaveCount(0);
});
