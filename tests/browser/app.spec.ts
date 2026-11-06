import { test, expect } from "@playwright/test";
test("controle, fonte direta, favorito e persistência", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "⌂ Início", exact: true }),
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
    page.getByRole("button", { name: "⌂ Início", exact: true }),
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
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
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
    page.getByText("E2 · Série sintética S01E02", { exact: true }),
  ).toBeVisible();
});

test("cores e estilo de legenda persistem sem seletor nativo na TV", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await expect(page.locator("input[type=color]")).toHaveCount(0);
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await page.getByLabel("Fonte", { exact: true }).selectOption("Georgia");
  await page.getByLabel("Posição", { exact: true }).selectOption("top");
  await page.reload();
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await expect(page.getByLabel("Fonte", { exact: true })).toHaveValue(
    "Georgia",
  );
  await expect(page.getByLabel("Posição", { exact: true })).toHaveValue("top");
  await page.screenshot({
    path: "docs/screenshots/legendas.png",
    fullPage: true,
  });
});

test("prévia e tela cheia compartilham a mesma sessão AVPlay", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.playerProbe = { opens: 0, seeks: [], state: "NONE", rects: [] };
    w.webapis = {
      avplay: {
        open() {
          w.playerProbe.opens++;
          w.playerProbe.state = "IDLE";
        },
        getState() {
          return w.playerProbe.state;
        },
        setDisplayRect(...args: any[]) {
          w.playerProbe.rects.push(args);
        },
        setDisplayMethod() {},
        setListener() {},
        setBufferingParam() {},
        prepareAsync(ok: () => void) {
          w.playerProbe.state = "READY";
          ok();
        },
        play() {
          w.playerProbe.state = "PLAYING";
        },
        pause() {
          w.playerProbe.state = "PAUSED";
        },
        stop() {
          w.playerProbe.state = "READY";
        },
        close() {
          w.playerProbe.state = "NONE";
        },
        seekTo(ms: number) {
          w.playerProbe.seeks.push(ms);
        },
        getCurrentTime() {
          return 120000;
        },
        getDuration() {
          return 600000;
        },
        getTotalTrackInfo() {
          return [];
        },
        setSilentSubtitle() {},
      },
    };
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "test",
      name: "Teste",
      type: "direct",
      kind: "live",
      enabled: true,
      allowHttp: false,
      interval: 0,
      url: "https://media.example/live.ts",
    });
    await db.media.bulkPut([
      {
        id: "live",
        sourceId: "test",
        externalId: "live",
        title: "Canal de teste",
        kind: "live",
        category: "Notícias",
        url: "https://media.example/live.ts",
        added: 0,
      },
      {
        id: "movie",
        sourceId: "test",
        externalId: "movie",
        title: "Filme de teste",
        kind: "movie",
        category: "Drama",
        url: "https://media.example/movie.mp4",
        position: 45000,
        added: 0,
      },
    ]);
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  await page.getByRole("button", { name: /1 ◉ Canal de teste/ }).click();
  await expect(page.locator(".player-preview")).toBeVisible();
  await page.getByRole("button", { name: "⛶ Tela cheia", exact: true }).click();
  await expect(page.locator(".player-fullscreen")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".player-preview")).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.opens)).toBe(1);
  await page.getByRole("button", { name: "■ Parar prévia" }).click();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.getByRole("button", { name: /Filme de teste Drama/ }).click();
  await page.getByRole("button", { name: "Continuar de onde parou" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).playerProbe.seeks))
    .toEqual([45000]);
  await page.getByRole("button", { name: "← Fechar", exact: true }).click();
  await page
    .getByRole("button", { name: "Assistir do início", exact: true })
    .click();
  expect(await page.evaluate(() => (window as any).playerProbe.seeks)).toEqual([
    45000,
  ]);
});
