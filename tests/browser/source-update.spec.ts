import { test, expect } from "@playwright/test";

test("lista existente não atualiza durante o uso e orienta fechar e abrir o app", async ({ page }) => {
  let downloads = 0;
  await page.route("https://provider.example/update.m3u", async (route) => {
    downloads++;
    await route.abort();
  });
  await page.clock.install();
  await page.goto("/");
  await expect(page.locator(".app-sidebar")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "updating", name: "Minha lista", type: "m3u",
      url: "https://provider.example/update.m3u", enabled: true, updated: Date.now() - 86400000,
      interval: 1, kind: "movie", allowHttp: false });
    await db.media.put({ id: "updating:old", sourceId: "updating", externalId: "old",
      title: "Filme salvo", kind: "movie", category: "Filmes", added: 1 });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await expect(page.getByRole("button", { name: "Atualizar", exact: true })).toHaveCount(0);
  await expect(page.getByText("Para recarregar a biblioteca, feche o aplicativo e abra novamente.")).toBeVisible();
  await page.clock.fastForward(10000);
  expect(downloads).toBe(0);
  await expect(page.locator(".startup-screen")).toHaveCount(0);
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByText("Atualização (horas; 0 = manual)", { exact: true })).toHaveCount(0);
  await page.getByLabel("Nome da lista", { exact: true }).fill("Lista renomeada");
  await page.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(page.getByText("Alterações salvas. Feche o aplicativo e abra novamente para recarregar.")).toBeVisible();
  expect(downloads).toBe(0);
});
