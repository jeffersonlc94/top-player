import { test, expect } from "@playwright/test";
test("controle, fonte direta, favorito e persistência", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Seu conteúdo." }),
  ).toBeVisible();
  await page.screenshot({
    path: "docs/screenshots/inicio.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Conectar minha primeira fonte" })
    .click();
  await page
    .getByRole("button", { name: "+ Adicionar fonte", exact: true })
    .click();
  await page.getByLabel("Nome", { exact: true }).fill("Vídeo sintético");
  await page
    .getByRole("combobox", { name: "Tipo", exact: true })
    .selectOption("direct");
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://media.example/video.mp4");
  await page
    .getByRole("combobox", { name: "Classificação padrão", exact: true })
    .selectOption("movie");
  await page.getByRole("button", { name: "Salvar e importar" }).click();
  await expect(page.getByText("1 itens importados")).toBeVisible();
  await page.getByRole("button", { name: "▣ Filmes" }).click();
  await page
    .getByRole("button", { name: /Vídeo sintético.*Links diretos/ })
    .click();
  await page.getByRole("button", { name: "☆ Favoritar", exact: true }).click();
  await page.getByRole("button", { name: "← Voltar", exact: true }).click();
  await page.getByRole("button", { name: "☆ Favoritos", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Vídeo sintético.*Links diretos/ }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "☆ Favoritos", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Vídeo sintético.*Links diretos/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Seu conteúdo." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Sair do TOP PLAYER?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continuar aqui" }).click();
});
test("teclado virtual por OK e restauração por Voltar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "⌕ Pesquisar" }).click();
  const input = page.getByPlaceholder("Pesquisar títulos…");
  await input.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Teclado", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "a", exact: true }).click();
  await page.getByRole("button", { name: "b", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("ab");
  await expect(input).toBeFocused();
});

test("importa M3U e XMLTV, mostra guia e agrupa episódios", async ({
  page,
}) => {
  const now = new Date();
  const stamp = (d: Date) =>
    d.toISOString().replace(/[-:T]/g, "").slice(0, 14) + " +0000";
  const begin = stamp(new Date(now.getTime() - 3600000)),
    end = stamp(new Date(now.getTime() + 3600000));
  await page.route("https://media.example/catalog.m3u", (route) =>
    route.fulfill({
      contentType: "text/plain",
      body: '#EXTM3U\n#EXTINF:-1 tvg-id="test-channel" group-title="Notícias",Canal sintético\nhttps://media.example/live.m3u8\n#EXTINF:-1 group-title="Séries",Série sintética S01E02\nhttps://media.example/episode.mp4',
    }),
  );
  await page.route("https://media.example/epg.xml", (route) =>
    route.fulfill({
      contentType: "application/xml",
      body: `<tv><programme channel="test-channel" start="${begin}" stop="${end}"><title>Programa de teste</title></programme></tv>`,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "⚙ Configurações" }).click();
  await page
    .getByRole("button", { name: "+ Adicionar fonte", exact: true })
    .click();
  await page.getByLabel("Nome", { exact: true }).fill("Fonte sintética");
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://media.example/catalog.m3u");
  await page
    .getByLabel("URL XMLTV / EPG")
    .fill("https://media.example/epg.xml");
  await page.getByRole("button", { name: "Salvar e importar" }).click();
  await expect(page.getByText("3 itens importados")).toBeVisible();
  await page.getByRole("button", { name: "◉ TV ao Vivo" }).click();
  await page.getByRole("button", { name: "Abrir guia de programação" }).click();
  await expect(
    page.getByRole("heading", { name: "Guia de programação" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Programa de teste/ }).first(),
  ).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/guia.png", fullPage: true });
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await page
    .getByRole("button", { name: /SÉRIE Série sintética Séries/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Temporadas e episódios" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /E2 · Série sintética S01E02/ }),
  ).toBeVisible();
});
