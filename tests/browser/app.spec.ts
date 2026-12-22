import { test, expect, type Locator, type Page } from "@playwright/test";
async function choose(locator: Locator, value: string) {
  await locator.click();
  await locator
    .page()
    .locator(`[role="option"][data-value="${value}"]`)
    .click();
}
test("controle, fonte direta, favorito e persistência", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "⌂ Início", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/telas/inicio.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Conectar minha primeira fonte" })
    .click();
  await page
    .getByRole("button", { name: "+ Adicionar fonte", exact: true })
    .click();
  await page.getByLabel("Nome", { exact: true }).fill("Vídeo sintético");
  await choose(
    page.getByRole("combobox", { name: "Tipo", exact: true }),
    "direct",
  );
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://media.example/video.mp4");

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
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar fonte", exact: true }).click();
  const input = page.getByLabel("Nome da lista", { exact: true });
  await input.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Teclado", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "a", exact: true }).click();
  await page.getByRole("button", { name: "b", exact: true }).click();
  await expect(page.locator(".keyboard-value")).toHaveText("ab");
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.locator(".keyboard-value")).toHaveText("a");
  await page.getByRole("button", { name: "b", exact: true }).click();
  const keypad = page.getByRole("group", { name: "Teclado numérico" });
  await expect(keypad.getByRole("button")).toHaveText(Array.from("7894561230"));
  await page.getByRole("button", { name: "h", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(keypad.getByRole("button", { name: "7", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".keyboard-value")).toHaveText("ab7");
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("ab7");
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
  await page.getByLabel("Nome da lista", { exact: true }).fill("Fonte sintética");
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://media.example/catalog.m3u");
  await page
    .getByLabel("URL XMLTV / EPG")
    .fill("https://media.example/epg.xml");
  await page.getByRole("button", { name: "Salvar e importar" }).click();
  await expect(page.getByText("3 itens importados")).toBeVisible();
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  await page.getByRole("button", { name: /Todos os canais/ }).click();
  await page
    .getByRole("button", { name: "Guia de Programação", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Guia de Programação" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Programa de teste/ }).first(),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/telas/guia.png", fullPage: true });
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
  await choose(page.getByLabel("Fonte", { exact: true }), "Georgia");
  await choose(page.getByLabel("Posição", { exact: true }), "top");
  await page.reload();
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await expect(page.getByLabel("Fonte", { exact: true })).toContainText(
    "Georgia",
  );
  await expect(page.getByLabel("Posição", { exact: true })).toContainText(
    "Superior",
  );
  await page.screenshot({
    path: "test-results/telas/legendas.png",
    fullPage: true,
  });
});

test("log local registra interrupção e erro sem gravar a mensagem original", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("top-player:diagnostic-session", "1"));
  await page.goto("/");
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent("error", {
    message: "token-sintetico-privado",
  })));
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Armazenamento", exact: true }).click();
  await page.getByRole("button", { name: "Log de falhas", exact: true }).click();
  const log = page.getByRole("dialog", { name: "Log de falhas" });
  await expect(log).toContainText("previous-session-interrupted");
  await expect(log).toContainText("script-error");
  await expect(log).not.toContainText("token-sintetico-privado");
});

test("paleta aplica cores pelo controle na aparência e nas legendas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  for (const [tab, label, position] of [
    ["Aparência", "Cor principal", 0],
    ["Legendas", "Cor da legenda", 0],
    ["Legendas", "Fundo da legenda", 1],
  ] as const) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    const opener = page.getByRole("button", { name: "Abrir paleta de cores" }).nth(position);
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: `Paleta de cores · ${label}` });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("ArrowRight");
    const swatch = dialog.locator(".color-palette-grid button:focus");
    const chosen = await swatch.getAttribute("value");
    expect(chosen).toMatch(/^#[0-9a-f]{6}$/);
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Cor escolhida")).toHaveText(chosen!);
    await dialog.locator(".color-palette-grid button").last().focus();
    await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("button", { name: "Aplicar cor", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(page.getByRole("button", { name: `Editar ${label.toLowerCase()}: ${chosen}` })).toBeVisible();
  }
});

test("prévia e tela cheia compartilham a mesma sessão AVPlay", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.playerProbe = { opens: 0, seeks: [], state: "NONE", rects: [], displayModes: [] };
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
        setDisplayMethod(mode: string) { w.playerProbe.displayModes.push(mode); },
        setListener(listener: any) {
          w.playerProbe.listener = listener;
        },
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
        seekTo(ms: number, success?: () => void) {
          w.playerProbe.seeks.push(ms);
          success?.();
        },
        getCurrentTime() {
          return 120000;
        },
        getDuration() {
          return 600000;
        },
        getTotalTrackInfo() {
          return [
            { type: "VIDEO", index: 0 },
            { type: "AUDIO", index: 1, extra_info: '{"language":"pt-BR"}' },
            { type: "AUDIO", index: 2, extra_info: '{"language":"pt-PT"}' },
            { type: "TEXT", index: 3, extra_info: '{"track_lang":"eng"}' },
          ];
        },
        setSelectTrack() {},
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
  await page.getByRole("button", { name: /Todos os canais/ }).click();
  await page.evaluate(async () => {
    const { useStore } = await import("/src/app/store.ts" as string);
    (window as any).itemsBeforeLivePlay = useStore.getState().items;
  });
  const liveButton = page.getByRole("button", { name: /1 ◉ Canal de teste/ });
  await liveButton.click();
  await expect(page.locator(".player-preview")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    return Boolean((await db.media.get("live"))?.lastWatched);
  })).toBe(true);
  expect(await page.evaluate(async () => {
    const { useStore } = await import("/src/app/store.ts" as string);
    return useStore.getState().items === (window as any).itemsBeforeLivePlay;
  })).toBe(true);
  await expect(liveButton).toBeFocused();
  await liveButton.evaluate((element) => (element as HTMLElement).blur());
  await page.keyboard.press("ArrowDown");
  await expect(liveButton).toBeFocused();
  await page.evaluate(() =>
    (window as any).playerProbe.listener.onstreamcompleted(),
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).playerProbe.opens))
    .toBe(2);

  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { invalidateEpg } = await import("/src/epg/repository.ts" as string);
    const now = Date.now();
    await db.epg.bulkPut([
      {
        id: "guide-now",
        sourceId: "test",
        channel: "channel",
        channelNames: ["Canal de teste"],
        title: "Programa atual",
        start: now - 600000,
        end: now + 600000,
      },
      {
        id: "guide-next",
        sourceId: "test",
        channel: "channel",
        channelNames: ["Canal de teste"],
        title: "Programa futuro",
        description: "Sinopse do programa futuro",
        start: now + 600000,
        end: now + 2400000,
      },
    ]);
    invalidateEpg();
  });
  await page
    .getByRole("button", { name: "Guia de Programação", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Programa atual/ }),
  ).toBeVisible();
  const guideChannel = page.locator(".guide-channel").filter({ hasText: "Canal de teste" });
  await expect(guideChannel).toBeFocused();
  await expect(page.getByRole("button", { name: /Programa atual/ })).toHaveClass(/programme-now/);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: /Programa atual/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(guideChannel).toBeFocused();
  await page.getByRole("button", { name: /Programa futuro/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Programa futuro" }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.opens)).toBe(2);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Programa futuro" }),
  ).toHaveCount(0);
  const guideBounds = await page.locator(".interactive-guide").boundingBox();
  expect(guideBounds!.y + guideBounds!.height).toBeLessThanOrEqual(1080);
  expect(await page.locator(".guide-row").count()).toBeLessThanOrEqual(8);
  await page.evaluate(async () => {
    const { useStore } = await import("/src/app/store.ts" as string);
    useStore.setState({ categoryHints: Array.from({ length: 60 }, (_, i) => ({
      sourceId: "test", kind: "live", name: `Categoria ${String(i).padStart(2, "0")}`,
    })) });
  });
  const guideCategory = page.getByRole("combobox", { name: "Categoria do guia" });
  await guideCategory.click();
  const categoryOptions = page.getByRole("listbox", { name: "Categoria do guia" });
  const nativeBeforeScroll = await page.evaluate(() => ({
    modes: (window as any).playerProbe.displayModes.length,
    rects: (window as any).playerProbe.rects.length,
  }));
  for (let i = 0; i < 70; i++) await page.keyboard.press("ArrowDown");
  await expect(categoryOptions.getByRole("option").last()).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
  await expect(categoryOptions.getByRole("option").last()).toBeFocused();
  expect(await page.evaluate(() => ({
    modes: (window as any).playerProbe.displayModes.length,
    rects: (window as any).playerProbe.rects.length,
  }))).toEqual(nativeBeforeScroll);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Lista de Canais", exact: true })
    .click();
  await expect(page.locator(".epg-days button").first()).toBeVisible();
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    for (const selector of [".live-pages", ".epg-days", ".live-program"]) {
      await expect.poll(async () => {
        const bounds = await page.locator(selector).boundingBox();
        return Boolean(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height);
      }).toBe(true);
    }
  }
  expect(await page.evaluate(() => (window as any).playerProbe.opens)).toBe(2);
  expect(
    await page.evaluate(() =>
      (window as any).playerProbe.rects.every(
        (r: number[]) =>
          r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= 1920 && r[1] + r[3] <= 1080,
      ),
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "⛶ Tela cheia", exact: true }).click();
  await expect(page.locator(".player-fullscreen")).toBeVisible();
  await expect(page.locator(".player-fullscreen h1 + .player-programme")).toHaveText("Programa atual");
  await expect(page.locator(".player-fullscreen .track-trigger")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Proporção de tela/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".player-preview")).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.opens)).toBe(2);
  await page.getByRole("button", { name: "■ Parar prévia" }).click();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.getByRole("button", { name: /Filme de teste Drama/ }).click();
  await page.getByRole("button", { name: "Continuar de onde parou" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).playerProbe.seeks))
    .toEqual([45000]);
  await page.evaluate(() => {
    for (const [key, keyCode] of [["ChannelUp", 427], ["ChannelDown", 428]] as const)
      document.dispatchEvent(new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true }));
  });
  await expect(page.locator(".player-fullscreen h1")).toHaveText("Filme de teste");
  await page.getByRole("button", { name: "⚙ Áudio e legendas" }).click();
  await expect(
    page.getByRole("button", { name: "Português (Brasil)", exact: true }),
  ).toBeVisible();
  const audioTab = page.getByRole("button", { name: "Áudio", exact: true });
  await expect(audioTab).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Português (Brasil)", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(audioTab).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Legendas", exact: true })).toBeFocused();
  await page
    .getByRole("button", { name: "Português (Portugal)", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Português \(Portugal\)/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await expect(page.getByRole("button", { name: /Inglês/ })).toBeVisible();
  await expect(page.getByText("Deslocamento:", { exact: false })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Ajustar tempo da legenda" }).click();
  await expect(
    page.getByRole("button", { name: "Atrasar legenda · 0,25 s" }),
  ).toBeVisible();
  const panel = await page.locator(".track-panel").boundingBox();
  expect(panel!.width).toBeLessThanOrEqual(1920 * 0.34);
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "⚙ Áudio e legendas", exact: true }),
  ).toBeFocused();
  const slider = page.getByRole("slider", { name: "Posição do vídeo" });
  await page.evaluate(() =>
    (window as any).playerProbe.listener.onsubtitlechange(
      "30000",
      "Legenda de teste",
    ),
  );
  await expect(page.locator(".subtitle")).toContainText("Legenda de teste");
  const cue = await page.locator(".subtitle").boundingBox();
  const controls = await page.locator(".player-controls").boundingBox();
  expect(cue!.y + cue!.height).toBeLessThan(controls!.y);
  await slider.focus();
  await expect(page.locator(".player-fullscreen")).not.toHaveClass(
    /show-controls/,
    { timeout: 8000 },
  );
  // Com os controles escondidos, o primeiro OK só mostra e foca Pausar; o segundo pausa.
  await page.keyboard.press("Enter");
  await expect(page.locator(".player-fullscreen")).toHaveClass(/show-controls/);
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Reproduzir", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeFocused();
  await expect(page.locator(".player-fullscreen")).not.toHaveClass(
    /show-controls/,
    { timeout: 8000 },
  );
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".player-fullscreen")).toHaveClass(/show-controls/);
  await expect(slider).toHaveAttribute("aria-valuemax", "600");
  await slider.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeFocused();
  const opensBeforeAspect = await page.evaluate(() => (window as any).playerProbe.opens);
  await page.getByRole("button", { name: "Proporção de tela · Original" }).click();
  await expect(page.getByRole("button", { name: "Proporção de tela · Preencher" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.displayModes.at(-1)))
    .toBe("PLAYER_DISPLAY_MODE_FULL_SCREEN");
  await page.getByRole("button", { name: "Proporção de tela · Preencher" }).click();
  await expect(page.getByRole("button", { name: "Proporção de tela · 4:3" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.rects.at(-1)))
    .toEqual([240, 0, 1440, 1080]);
  await page.getByRole("button", { name: "Proporção de tela · 4:3" }).click();
  expect(await page.evaluate(() => (window as any).playerProbe.displayModes.at(-1)))
    .toBe("PLAYER_DISPLAY_MODE_FULL_SCREEN");
  expect(await page.evaluate(() => (window as any).playerProbe.rects.at(-1)))
    .toEqual([0, 135, 1920, 810]);
  await page.getByRole("button", { name: "Proporção de tela · Letterbox" }).click();
  expect(await page.evaluate(() => (window as any).playerProbe.displayModes.at(-1)))
    .toBe("PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO");
  expect(await page.evaluate(() => (window as any).playerProbe.opens)).toBe(opensBeforeAspect);
  await slider.focus();
  const before = await page.evaluate(() => [
    ...(window as any).playerProbe.seeks,
  ]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".timeline-times strong")).toContainText("Ir para");
  expect(await page.evaluate(() => (window as any).playerProbe.seeks)).toEqual(
    before,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Reprodutor" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).playerProbe.seeks)).toEqual(
    before,
  );
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(1850);
  await page.keyboard.up("ArrowRight");
  const target = Number(await slider.getAttribute("aria-valuenow"));
  expect(target).toBeGreaterThan(130);
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => (window as any).playerProbe.seeks.length))
    .toBe(before.length + 1);
  const after = await page.evaluate(() => (window as any).playerProbe.seeks);
  expect(after[after.length - 1]).toBe(target * 1000);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Assistir do início", exact: true })
    .click();
  expect(
    (await page.evaluate(() => (window as any).playerProbe.seeks))[0],
  ).toBe(45000);
});

test("categorias recolhem, seis capas, foco e posição são restaurados", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "layout",
      name: "Layout",
      type: "direct",
      kind: "movie",
      url: "https://media.example/movie.mp4",
      enabled: true,
      allowHttp: false,
      interval: 0,
    });
    await db.media.bulkPut(
      Array.from({ length: 75 }, (_, i) => ({
        id: "film-" + i,
        sourceId: "layout",
        externalId: String(i),
        title: "Filme de teste " + String(i).padStart(2, "0"),
        kind: "movie",
        category: i < 72 ? "Aventura" : "Drama",
        url: "https://media.example/movie.mp4",
        added: 100 - i,
      })),
    );
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".catalog-categories")).toBeVisible();
  await page.getByRole("button", { name: "Aventura 72", exact: true }).click();
  await expect(page.locator(".catalog-categories")).toHaveCount(0);
  expect(
    await page
      .locator(".cards")
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(6);
  await expect(page.locator(".search-pad")).toHaveCount(0);
  await page.getByRole("button", { name: "Próxima →", exact: true }).click();
  const first = page.locator(".card").first();
  await expect(first).toBeFocused();
  const label = await first.getAttribute("data-media-id");
  await page.getByRole("button", { name: "⌂ Início", exact: true }).click();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.getByText("Página 2 de 2", { exact: true })).toBeVisible();
  await expect(page.locator(".card").first()).toHaveAttribute(
    "data-media-id",
    label!,
  );
  await expect(page.locator(".card").first()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".catalog-categories")).toBeVisible();
  await page.getByRole("button", { name: "Aventura 72", exact: true }).click();
  await page.screenshot({
    path: "test-results/telas/filmes.png",
    fullPage: true,
  });
});

test("detalhes M3U consultam metadados da fonte por correspondência única", async ({
  page,
}) => {
  await page.route("https://media.example/player_api.php?*", (route) => {
    const action = new URL(route.request().url()).searchParams.get("action");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        action === "get_vod_streams"
          ? [{ stream_id: 42, name: "Filme de teste", year: "2020" }]
          : {
              info: {
                plot: "Sinopse fornecida pela fonte de teste.",
                year: "2020",
                genre: "Aventura",
                duration_secs: 5400,
              },
            },
      ),
    });
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "meta",
      name: "Fonte teste",
      type: "m3u",
      kind: "live",
      url: "https://media.example/get.php",
      username: "demo",
      password: "synthetic",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.put({
      id: "meta-film",
      sourceId: "meta",
      externalId: "url",
      title: "Filme de teste (2020)",
      kind: "movie",
      category: "FILMES: Aventura",
      url: "https://media.example/film.mp4",
      added: 1,
    });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".card").first().click();
  await expect(
    page.getByRole("button", { name: "▶ Assistir", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByText("Sinopse fornecida pela fonte de teste.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".card").first().click();
  await expect(
    page.getByRole("button", { name: "▶ Assistir", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByText("Sinopse fornecida pela fonte de teste.", { exact: true }),
  ).toBeVisible();
});

test("seletores TV fecham por Voltar sem alterar valor e restauram foco", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Geral", exact: true }),
  ).toBeFocused();
  await expect(page.locator("select")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Aparência", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Aparência", exact: true }).click();
  await page.getByRole("button", { name: /^Editar cor principal:/i }).click();
  await expect(
    page.getByLabel("Cor principal hexadecimal", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Geral", exact: true }).click();
  const combo = page.getByRole("combobox", { name: "Intervalo dos destaques" });
  await combo.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(combo).toBeFocused();
  await expect(combo).toContainText("30 segundos");
  await combo.click();
  await page.locator('[role=option][data-value="60"]').click();
  await expect(combo).toContainText("60 segundos");
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await page.getByRole("button", { name: "Geral", exact: true }).click();
  await expect(combo).toContainText("60 segundos");
});

test("primeiro canal dá acesso aos controles superiores e volta às categorias pela esquerda", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "nav",
      name: "Teste",
      type: "direct",
      url: "https://media.example/live/1.ts",
      kind: "live",
      enabled: true,
      allowHttp: false,
      interval: 0,
    });
    await db.media.bulkPut(
      Array.from({ length: 65 }, (_, i) => ({
        id: "nav-" + i,
        sourceId: "nav",
        externalId: String(i),
        title: "Canal " + i,
        kind: "live",
        category: "Esportes",
        url: "https://media.example/live/" + i + ".ts",
        added: 1,
      })),
    );
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  const categorySearch = page.getByRole("textbox", { name: "Pesquisar categorias" });
  await categorySearch.focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("button", { name: "Lista de Canais" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Guia de Programação" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".interactive-guide")).toBeVisible();
  await page.getByRole("button", { name: "Lista de Canais" }).click();
  await page.getByRole("button", { name: "Esportes 65", exact: true }).click();
  const first = page.locator(".live-channel").first();
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("button", { name: "☷ Categorias" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Pesquisar canais" })).toBeFocused();
  await expect(
    page.getByRole("textbox", { name: "Pesquisar canais" }),
  ).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("button", { name: "Guia de Programação" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".interactive-guide")).toBeVisible();
  await page.getByRole("button", { name: "Lista de Canais" }).click();
  await first.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("button", { name: "Esportes 65", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toBeFocused();
  for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowDown");
  await expect(page.locator(".live-channel").first()).toBeFocused();
  await expect(
    page.locator(".live-channel .channel-number").first(),
  ).toHaveText("31");
  await page
    .getByRole("button", { name: "Pesquisar canais", exact: true })
    .click();
  const pad = page.getByRole("group", { name: "Teclado da pesquisa" });
  await expect(pad.getByRole("button", { name: "a", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("button", { name: "Pesquisar canais" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("textbox", { name: "Pesquisar canais" }),
  ).toHaveCount(0);
});

test("Home alterna destaques reais e detalhes não oferecem classificação manual", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "hero",
      name: "Teste",
      type: "direct",
      url: "https://media.example/movie.mp4",
      kind: "movie",
      enabled: true,
      allowHttp: false,
      interval: 0,
    });
    await db.media.bulkPut(
      [1, 2, 3].map((i) => ({
        id: "hero-" + i,
        sourceId: "hero",
        externalId: String(i),
        title: "Destaque " + i,
        kind: "movie",
        category: "Aventura",
        description: "Sinopse real da fixture " + i,
        url: "https://media.example/" + i + ".mp4",
        added: 1,
      })),
    );
    await useStore.getState().load();
  });
  const old = await page.locator(".hero h1").textContent();
  await page.getByRole("button", { name: "Próximo destaque" }).click();
  await expect(page.locator(".hero h1")).not.toHaveText(old!);
  await page
    .getByRole("button", { name: "▶ Ver detalhes", exact: true })
    .click();
  await expect(page.getByText("Classificação", { exact: true })).toHaveCount(0);
});

test("QR aponta para a TV e exige MAC e Device Key; desligar encerra o acesso", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.tvResponses = [];
    w.webapis = { network: { getIp: () => "192.168.0.4", getMac: () => "AA:BB:CC:DD:EE:FF" } };
    w.Worker = class {
      onmessage: any;
      onerror: any;
      terminated = false;
      constructor() {
        w.tvWorker = this;
      }
      postMessage(data: any) {
        if (data.op === "start")
          queueMicrotask(() =>
            this.onmessage({
              data: { type: "ready", origin: "http://192.168.0.4:8791" },
            }),
          );
        if (data.op === "response") w.tvResponses.push(data);
      }
      terminate() {
        this.terminated = true;
      }
    };
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Dispositivo", exact: true }).click();
  await expect(
    page.getByPlaceholder("http://IP_DO_COMPUTADOR:8790"),
  ).toHaveCount(0);
  const toggle = page.getByLabel("Permitir acesso pelo celular nesta rede");
  await toggle.check();
  await expect(page.getByAltText("QR Code para acessar esta TV")).toBeVisible();
  await expect(page.locator(".tv-network-pairing .panel-address")).toHaveText(
    "http://192.168.0.4:8791",
  );
  await expect(page.locator(".tv-network-pairing .panel-address")).toBeInViewport({ ratio: 1 });
  const generateQr = page.getByRole("button", { name: "Gerar novo QR Code", exact: true });
  await generateQr.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Redefinir Device Key", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(generateQr).toBeFocused();
  await page.evaluate(async () => {
    const { useTvNetwork } = await import("/src/lan/server.ts" as string);
    const { deviceIdentity } = await import("/src/services/device.ts" as string);
    const w = window as any;
    await w.tvWorker.onmessage({
      data: {
        type: "request",
        id: 1,
        method: "POST",
        path: "/api/pair",
        headers: {},
        body: JSON.stringify({
          invitation: useTvNetwork.getState().invitation.token,
          mac: deviceIdentity().mac,
          deviceKey: deviceIdentity().pin,
        }),
      },
    });
  });
  await expect(page.getByAltText("QR Code para acessar esta TV")).toHaveCount(
    0,
  );
  const authorized = await page.evaluate(async () => {
    const { pairing } = await import("/src/lan/server.ts" as string);
    const pair = JSON.parse(
      (window as any).tvResponses.find((r: any) => r.id === 1).body,
    );
    (window as any).testSession = pair.session;
    return pairing.authorized(pair.session);
  });
  expect(authorized).toBe(true);
  expect(
    await page.evaluate(async () => {
      const { pairing } = await import("/src/lan/server.ts" as string);
      return pairing.authorized((window as any).testSession);
    }),
  ).toBe(true);
  await toggle.uncheck();
  await page.waitForTimeout(150);
  expect(
    await page.evaluate(async () => {
      const { pairing } = await import("/src/lan/server.ts" as string);
      return pairing.authorized((window as any).testSession);
    }),
  ).toBe(false);
  expect(await page.evaluate(() => (window as any).tvWorker.terminated)).toBe(
    true,
  );
  await expect(page.locator(".connection-state.offline")).toContainText(
    "Desligado",
  );
});

test("séries consultam metadados e episódios ao abrir os detalhes", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("https://auto.example/player_api.php?*", (route) => {
    const u = new URL(route.request().url());
    const action = u.searchParams.get("action");
    if (action) requests.push(action);
    const id = u.searchParams.get("series_id");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        action === "get_series"
          ? [
              { series_id: 10, name: "Série Alfa" },
              { series_id: 20, name: "Série Beta" },
            ]
          : {
              info: {
                cover: `https://auto.example/${id}.jpg`,
                plot: `Sinopse ${id}`,
              },
              episodes: {
                "1": [
                  {
                    id: Number(id) + 1,
                    episode_num: 1,
                    title: "Primeiro episódio",
                    container_extension: "mp4",
                    info: { plot: "Episódio da fonte" },
                  },
                  {
                    id: Number(id) + 2,
                    episode_num: 2,
                    title: "Segundo episódio",
                    container_extension: "mp4",
                  },
                ],
              },
            },
      ),
    });
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "auto",
      name: "Fonte",
      type: "m3u",
      kind: "live",
      url: "https://auto.example/get.php",
      username: "demo",
      password: "synthetic",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.bulkPut(
      ["Alfa", "Beta"].map((n, i) => ({
        id: "auto-" + i,
        sourceId: "auto",
        externalId: n,
        title: "Série " + n,
        kind: "series",
        category: "Séries",
        image: "https://auto.example/wrong.jpg",
        added: i,
      })),
    );
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await page.locator(".catalog-categories button").first().click();
  await page.waitForTimeout(850);
  expect(requests).toEqual([]);
  await page.locator(".card").first().click();
  await expect(
    page.getByText("Primeiro episódio", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "▶ Assistir episódio", exact: true }).first(),
  ).toBeVisible();
  expect(requests.filter((action) => action === "get_series_info")).toHaveLength(1);
  await page.getByRole("combobox", { name: "Temporada", exact: true }).focus();
  const episodeRows = page.locator(".details-body .episode");
  const watch = (index: number) => episodeRows.nth(index).getByRole("button", { name: /Assistir episódio/ });
  await page.keyboard.press("ArrowDown");
  await expect(watch(0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(episodeRows.first().getByRole("button", { name: "Marcar assistido" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(watch(1)).toBeFocused();
  const before = await page.locator(".details-header").boundingBox();
  await page
    .locator(".details-body")
    .evaluate((el) => (el.scrollTop = el.scrollHeight));
  const after = await page.locator(".details-header").boundingBox();
  expect(after!.y).toBe(before!.y);
  await expect(page.locator(".details-poster")).toBeVisible();
});

test("destaque mantém o filme selecionado enquanto a sinopse chega", async ({
  page,
}) => {
  await page.route("https://home.example/player_api.php?*", async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        info: {
          plot: "Sinopse real do destaque",
          movie_image: "https://home.example/capa.jpg",
        },
        movie_data: { name: "Destaque" },
      }),
    });
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "home",
      name: "Fonte",
      type: "m3u",
      kind: "live",
      url: "https://home.example/get.php",
      username: "demo",
      password: "synthetic",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.put({
      id: "home-film",
      sourceId: "home",
      externalId: "1",
      title: "Destaque",
      kind: "movie",
      category: "Filmes",
      url: "https://home.example/movie/demo/synthetic/1.mp4",
      added: 1,
    });
    await useStore.getState().load();
  });
  await expect(page.locator(".hero h1")).toHaveText("Destaque");
  await expect(page.locator(".hero")).toContainText("Sinopse real do destaque");
  await expect(page.locator(".hero h1")).toHaveText("Destaque");
});

test("idiomas complementares respeitam índices AVPlay e podem ser desligados sem reiniciar o vídeo", async ({
  page,
}) => {
  let queries = 0;
  const ebml = (id: string, body: Buffer) => Buffer.concat([
    Buffer.from(id, "hex"), Buffer.from([0x80 | body.length]), body,
  ]);
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE(1000000);
  const track = (kind: number, language: string) => ebml("ae", Buffer.concat([
    ebml("83", Buffer.from([kind])),
    ebml("22b59d", Buffer.from(language)),
  ]));
  const mediaHeader = Buffer.concat([
    ebml("1a45dfa3", Buffer.alloc(0)),
    ebml("18538067", Buffer.concat([
      ebml("1549a966", ebml("4489", duration)),
      ebml("1654ae6b", Buffer.concat([
        track(2, "en"), track(2, "pt"), track(17, "pt-BR"),
        track(17, "pt-BR"), track(17, "pt-BR"),
      ])),
    ])),
  ]);
  await page.route("https://media.example/file.mkv", (route) => {
    queries++;
    expect(route.request().headers().range).toBe("bytes=0-262143");
    return route.fulfill({ status: 206, contentType: "video/x-matroska", body: mediaHeader });
  });
  await page.addInitScript(() => {
    const w = window as any;
    w.probePlayer = { opens: 0, selected: [], state: "NONE" };
    w.webapis = {
      avplay: {
        open() {
          w.probePlayer.opens++;
          w.probePlayer.state = "IDLE";
        },
        getState: () => w.probePlayer.state,
        setDisplayRect() {},
        setDisplayMethod() {},
        setListener() {},
        setBufferingParam() {},
        prepareAsync(ok: () => void) {
          w.probePlayer.state = "READY";
          ok();
        },
        play() {
          w.probePlayer.state = "PLAYING";
        },
        pause() {
          w.probePlayer.state = "PAUSED";
        },
        stop() {
          w.probePlayer.state = "IDLE";
        },
        close() {
          w.probePlayer.state = "NONE";
        },
        getCurrentTime: () => 10000,
        getDuration: () => 1000000,
        seekTo(_n: number, done: () => void) {
          done?.();
        },
        setSilentSubtitle() {},
        getTotalTrackInfo: () => [
          {
            type: "AUDIO",
            index: 2,
            extra_info:
              '{"language":"por","channels":"2","sample_rate":"48000"}',
          },
          {
            type: "AUDIO",
            index: 9,
            extra_info: '{"language":"","channels":"2","sample_rate":"48000"}',
          },
          { type: "TEXT", index: 12, extra_info: '{"track_lang":""}' },
          { type: "TEXT", index: 19, extra_info: '{"track_lang":""}' },
          { type: "TEXT", index: 25, extra_info: '{"track_lang":""}' },
        ],
        setSelectTrack(type: string, index: number) {
          w.probePlayer.selected.push({ type, index });
        },
      },
    };
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "probe",
      name: "Fonte",
      type: "direct",
      kind: "movie",
      url: "https://media.example/file.mkv",
      enabled: true,
      allowHttp: false,
      interval: 0,
    });
    await db.media.put({
      id: "probe-movie",
      sourceId: "probe",
      externalId: "movie",
      title: "Filme com idiomas",
      kind: "movie",
      category: "Filmes",
      url: "https://media.example/file.mkv",
      added: 1,
    });
    await useStore.getState().load();
    await useStore.getState().configure({
      ...useStore.getState().settings,
      probeLanguages: true,
    });
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".card").first().click();
  await page.getByRole("button", { name: "▶ Assistir", exact: true }).click();
  await page
    .getByRole("button", { name: "⚙ Áudio e legendas", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Inglês", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Inglês", exact: true }).click();
  expect(
    await page.evaluate(() => (window as any).probePlayer.selected),
  ).toContainEqual({ type: "AUDIO", index: 9 });
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Português \(Brasil\)/ }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Português \(Brasil\)/ })
    .nth(2)
    .click();
  expect(
    await page.evaluate(() => (window as any).probePlayer.selected),
  ).toContainEqual({ type: "TEXT", index: 25 });
  await page.evaluate(async () => {
    const { useStore } = await import("/src/app/store.ts" as string);
    await useStore
      .getState()
      .configure({ ...useStore.getState().settings, probeLanguages: false });
  });
  await expect(
    page
      .getByRole("button", { name: /Idioma não identificado.*legenda/ })
      .first(),
  ).toBeVisible();
  await page.evaluate(async () => {
    const { useStore } = await import("/src/app/store.ts" as string);
    await useStore
      .getState()
      .configure({ ...useStore.getState().settings, probeLanguages: true });
  });
  await expect(
    page.getByRole("button", { name: /Português \(Brasil\).*faixa 3/ }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(queries).toBe(1);
  expect(await page.evaluate(() => (window as any).probePlayer.opens)).toBe(1);
});

test("Configurações exige OK e Voltar fecha a aba antes de sair", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  const appearance = page.getByRole("button", {
    name: "Aparência",
    exact: true,
  });
  await appearance.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByText("Escolha uma opção", { exact: false }),
  ).toBeVisible();
  const player = page.getByRole("button", { name: "Player", exact: true });
  await player.focus();
  await page.keyboard.press("Enter");
  const checkbox = page.getByLabel("Reconexão automática com até 3 tentativas");
  await expect(checkbox).toBeVisible();
  const rect = await checkbox.boundingBox();
  expect(rect!.width).toBeGreaterThan(rect!.height);
  const checked = await checkbox.isChecked();
  await checkbox.focus();
  await page.keyboard.press("ArrowDown");
  expect(await checkbox.isChecked()).toBe(checked);
  await checkbox.focus();
  await page.keyboard.press("Enter");
  expect(await checkbox.isChecked()).toBe(!checked);
  await page.keyboard.press("Escape");
  await expect(
    page.getByText("Escolha uma opção", { exact: false }),
  ).toBeVisible();
  await expect(player).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByText("BEM-VINDO AO SEU ESPAÇO")).toBeVisible();
});

test("série longa mantém cabeçalho, separa temporada e pagina episódios sem sobreposição", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "layout",
      name: "Teste",
      type: "direct",
      url: "https://media.example/demo.mp4",
      kind: "series",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    const base = {
      sourceId: "layout",
      kind: "series",
      category: "Drama",
      series: "Série longa",
      added: 1,
    };
    await db.media.bulkPut([
      {
        ...base,
        id: "root-series",
        externalId: "root",
        title: "Série longa",
        image: "https://media.example/poster.png",
      },
      ...Array.from({ length: 25 }, (_, i) => ({
        ...base,
        id: "episode-" + i,
        externalId: String(i),
        title:
          "Um título de episódio bastante comprido para testar alinhamento e quebra de linha sem sobrepor os botões",
        season: 1,
        episode: i + 1,
        image: "https://media.example/episode.png",
        url: "https://media.example/episode.mp4",
      })),
    ]);
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await page.locator(".card").first().click();
  await expect(page.locator(".episode")).toHaveCount(20);
  const back = await page.locator(".details-header .close").boundingBox();
  const poster = await page.locator(".details-poster").boundingBox();
  expect(back!.y + back!.height).toBeLessThan(poster!.y);
  const label = await page.locator(".details-body label").first().boundingBox();
  const season = await page
    .getByRole("combobox", { name: "Temporada", exact: true })
    .boundingBox();
  expect(season!.y).toBeGreaterThan(label!.y + 15);
  const text = await page.locator(".episode-copy").first().boundingBox();
  const actions = await page.locator(".episode .actions").first().boundingBox();
  expect(text!.x + text!.width).toBeLessThan(actions!.x);
  await page
    .getByRole("button", { name: "Próximos episódios", exact: true })
    .click();
  await expect(page.locator(".episode")).toHaveCount(5);
  await expect(page.locator(".details-poster")).toBeVisible();
});

test("controles somem depois da preparação lenta do AVPlay", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    let state = "NONE";
    w.webapis = {
      avplay: {
        open() {
          state = "IDLE";
        },
        getState() {
          return state;
        },
        setDisplayRect() {},
        setDisplayMethod() {},
        setListener() {},
        setBufferingParam() {},
        prepareAsync(ok: () => void) {
          setTimeout(() => {
            state = "READY";
            ok();
          }, 7000);
        },
        play() {
          state = "PLAYING";
        },
        stop() {
          state = "READY";
        },
        close() {
          state = "NONE";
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
        getCurrentStreamInfo() {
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
      id: "slow",
      name: "Teste",
      type: "direct",
      url: "https://media.example/slow.mp4",
      kind: "movie",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.put({
      id: "slow",
      sourceId: "slow",
      externalId: "slow",
      kind: "movie",
      title: "Preparação lenta",
      category: "Teste",
      url: "https://media.example/slow.mp4",
      added: 0,
    });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".card").first().click();
  await page.getByRole("button", { name: "▶ Assistir", exact: true }).click();
  await expect(page.locator(".player-fullscreen")).toHaveClass(/show-controls/);
  await expect(page.getByText("Reproduzindo", { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await expect(page.locator(".player-fullscreen")).not.toHaveClass(
    /show-controls/,
    { timeout: 8000 },
  );
});

test("Séries antecipa capas na própria TV e mantém pesquisa fixa ao descer", async ({
  page,
}) => {
  let images = 0,
    pcRequests = 0;
  page.on("request", (r) => {
    if (/\/artwork(?:warm)?/.test(r.url())) pcRequests++;
  });
  await page.route("https://covers.example/*.png", (r) => {
    images++;
    return r.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1YQAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  });
  await page.route("https://covers.example/player_api.php?*", (r) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        Array.from({ length: 80 }, (_, i) => ({
          series_id: i + 1,
          name: "Série " + i,
          cover: `https://covers.example/${i}.png`,
        })),
      ),
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "covers",
      name: "Fonte",
      type: "m3u",
      url: "https://covers.example/get.php",
      username: "demo",
      password: "synthetic",
      kind: "live",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.bulkPut(
      Array.from({ length: 80 }, (_, i) => ({
        id: "cover-" + i,
        sourceId: "covers",
        externalId: String(i),
        title: "Série " + i,
        kind: "series",
        category: "Drama",
        added: i,
      })),
    );
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await expect.poll(() => images).toBeGreaterThan(36);
  expect(pcRequests).toBe(0);
  await page.locator(".catalog-categories > button").first().click();
  await page
    .locator(".catalog-toolbar")
    .getByRole("button", { name: "⌕ Pesquisar", exact: true })
    .click();
  const input = page.getByRole("textbox", {
    name: "Pesquisar títulos",
    exact: true,
  });
  await page.locator(".card").last().focus();
  await page
    .locator(".card")
    .last()
    .evaluate((el) => el.scrollIntoView({ block: "end" }));
  const header = await page.locator(".catalog-header").boundingBox();
  const search = await input.boundingBox();
  expect(header!.y).toBeGreaterThanOrEqual(-1);
  expect(search!.y).toBeGreaterThanOrEqual(0);
  expect(search!.y + search!.height).toBeLessThan(1080);
  const count = images;
  await page.getByRole("button", { name: "⌂ Início", exact: true }).click();
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await page.waitForTimeout(500);
  expect(images).toBe(count);
  expect(pcRequests).toBe(0);
});

async function seedNavigationCategories(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "edges",
      name: "Fonte",
      type: "direct",
      kind: "movie",
      url: "https://media.example/test.mp4",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.bulkPut(
      ["movie", "series", "live"].flatMap((kind) =>
        Array.from({ length: 22 }, (_, i) => ({
          id: kind + i,
          sourceId: "edges",
          externalId: String(i),
          title: "Título comprido de demonstração " + i,
          kind,
          category: "Categoria " + String(i).padStart(2, "0"),
          url: "https://media.example/test.mp4",
          added: i,
          position: kind === "movie" ? 1000 : undefined,
          lastWatched: i,
        })),
      ),
    );
    await useStore.getState().load();
  });
}

test("a seta para baixo mantém o foco no fim das categorias e dos itens", async ({ page }) => {
  await seedNavigationCategories(page);
  for (const [name, selector] of [
    ["▣ Filmes", ".category-scroll"],
    ["▤ Séries", ".category-scroll"],
    ["◉ TV ao Vivo", ".live-categories .live-scroll"],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    const list = page.locator(selector);
    const lastCategory = list.locator("button").last();
    await lastCategory.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(lastCategory).toBeFocused();
    await page.keyboard.press("Enter");
    const lastItem = page.locator(selector.startsWith(".live-categories") ? ".live-channel" : ".catalog-content .card").last();
    await expect(lastItem).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(lastItem).toBeFocused();
  }
});

test("categorias e foco ficam inteiros em Filmes, Séries e TV ao vivo", async ({
  page,
}) => {
  await seedNavigationCategories(page);
  for (const [name, selector] of [
    ["▣ Filmes", ".category-scroll"],
    ["▤ Séries", ".category-scroll"],
    ["◉ TV ao Vivo", ".live-categories .live-scroll"],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    const list = page.locator(selector);
    await expect(list).toBeVisible();
    await list.locator("button").nth(13).focus();
    await page.waitForTimeout(250);
    const clipping = await list.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [...el.querySelectorAll("button")]
        .filter((b) => {
          const x = b.getBoundingClientRect();
          return (
            x.bottom > r.top + 8.5 &&
            x.top < r.bottom - 8.5 &&
            (x.top < r.top + 7.5 || x.bottom > r.bottom - 7.5)
          );
        })
        .map((b) => b.textContent);
    });
    expect(clipping, JSON.stringify(await list.evaluate((el) => ({
      height: el.getBoundingClientRect().height, configured: (el as HTMLElement).style.height,
      scroll: el.scrollTop, rows: [...el.querySelectorAll("button")].slice(11, 16).map((b) => ({
        height: b.getBoundingClientRect().height,
        top: b.getBoundingClientRect().top - el.getBoundingClientRect().top,
      })),
    })), null, 2)).toEqual([]);
    const visibleCount = await list.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [...el.querySelectorAll("button")].filter((b) => {
        const x = b.getBoundingClientRect();
        return x.top >= r.top && x.bottom <= r.bottom;
      }).length;
    });
    expect(visibleCount).toBeGreaterThanOrEqual(3);
    const focus = await list
      .locator("button")
      .nth(13)
      .evaluate((el) => getComputedStyle(el).outlineOffset);
    expect(parseFloat(focus)).toBeLessThanOrEqual(0);

  }
  await page.getByRole("button", { name: "⌂ Início", exact: true }).click();
  const row = page.locator(".home-row").filter({
    has: page.getByRole("heading", {
      name: "Continuar assistindo",
      exact: true,
    }),
  });
  const card = row.locator(".card").last();
  await card.focus();
  await page.waitForTimeout(150);
  const bounds = await card.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(1080);
  expect(
    await card
      .locator("strong")
      .evaluate((el) => getComputedStyle(el).whiteSpace),
  ).toBe("normal");
});

test("prévia de legenda é compacta e recebe foco ao descer", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  const shadow = page.getByLabel("Sombra", { exact: true });
  await shadow.focus();
  await page.keyboard.press("ArrowDown");
  const preview = page.getByRole("img", { name: "Prévia da legenda" });
  await expect(preview).toBeFocused();
  await expect(preview).toContainText("Assim suas legendas aparecerão.");
  const box = await preview.boundingBox();
  expect(box!.height).toBeLessThan(200);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThan(1080);
  await page.keyboard.press("ArrowUp");
  await expect(shadow).toBeFocused();
});

test("guia virtualiza mil canais e mantém navegação por horário sem abrir vídeo", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "large-guide",
      name: "Teste",
      type: "direct",
      url: "https://media.example/live.ts",
      kind: "live",
      enabled: true,
      allowHttp: false,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.bulkPut(
      Array.from({ length: 1000 }, (_, i) => ({
        id: "live-" + i,
        sourceId: "large-guide",
        externalId: String(i),
        tvgId: "channel-" + i,
        title: "Canal " + String(i).padStart(4, "0"),
        kind: "live",
        category: "Categoria real",
        url: "https://media.example/live.ts",
        added: 0,
      })),
    );
    await useStore.getState().load();
    // Os canais aparecem em ordem de nome, não na ordem do banco.
    (window as any).expectedGuideTitle = "Canal 0025";
  });
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  await page
    .getByRole("button", { name: "Guia de Programação", exact: true })
    .click();
  await expect(page.locator(".guide-viewport")).toHaveAttribute(
    "aria-rowcount",
    "1000",
  );
  await expect(page.locator('[data-guide-selected="true"]')).toBeFocused();
  const category = page.getByRole("combobox", { name: "Categoria do guia" });
  await category.click();
  const categoryOptions = page.getByRole("listbox", { name: "Categoria do guia" });
  await expect(categoryOptions.getByRole("option", { name: /Todos os canais/ })).toBeFocused();
  await page.locator('[data-guide-selected="true"]').evaluate((element) => (element as HTMLElement).focus());
  await page.keyboard.press("ArrowDown");
  await expect(categoryOptions.getByRole("option", { name: /Favoritos/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(categoryOptions).toBeHidden();
  await expect(category).toBeFocused();
  await page.locator('[data-guide-selected="true"]').focus();
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-guide-selected="true"]')).toContainText(
    await page.evaluate(() => (window as any).expectedGuideTitle),
  );
  expect(await page.locator(".guide-row").count()).toBeLessThanOrEqual(8);
  await expect(page.locator(".guide-track").first()).toContainText(
    "Sem informações",
  );
  const selected = await page.evaluate(
    () => (window as any).expectedGuideTitle,
  );
  await page
    .getByRole("button", { name: "Próximos horários", exact: true })
    .click();
  await page.getByRole("button", { name: "Agora", exact: true }).click();
  await expect(page.locator('[data-guide-selected="true"]')).toContainText(
    selected,
  );
  await page
    .getByRole("button", { name: "Lista de Canais", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Guia de Programação", exact: true })
    .click();
  await expect(page.locator('[data-guide-selected="true"]')).toContainText(
    selected,
  );
  const playingChannel = page.locator(".guide-channel").filter({ hasText: selected });
  await playingChannel.click();
  await playingChannel.click();
  await expect(page.locator(".player-fullscreen")).toBeVisible();
  await page.evaluate(() =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ChannelUp", keyCode: 427, bubbles: true })),
  );
  const playingTitle = await page.locator(".player-fullscreen h1").textContent();
  expect(playingTitle).not.toBe(selected);
  await expect(page.getByRole("button", { name: "Canal anterior", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".player-preview h1")).toHaveText(playingTitle!);
  await expect(page.locator('[data-guide-selected="true"]')).toHaveText(new RegExp(playingTitle!));
  await expect(page.locator('[data-guide-selected="true"]')).toBeFocused();
});

test("importação mantém tipos separados após reabrir e oferece diagnóstico sem classificação manual", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db, replaceCatalog } = await import(
      "/src/database/db.ts" as string
    );
    const { parseM3U } = await import(
      "/src/providers/M3UProvider.ts" as string
    );
    const { useStore } = await import("/src/app/store.ts" as string);
    const s: any = {
      id: "separate",
      name: "Fonte separada",
      type: "m3u",
      url: "https://media.example/list",
      kind: "movie",
      enabled: true,
      allowHttp: false,
      interval: 0,
      classificationVersion: 2,
      updated: Date.now(),
    };
    const rows = await parseM3U(
      '#EXTM3U\n#EXTINF:-1 group-title="Séries",Filme correto\nhttps://media.example/movie/u/p/1.mp4\n#EXTINF:-1 group-title="Filmes",História S01E01\nhttps://media.example/series/u/p/2.mkv\n#EXTINF:-1 group-title="24HS: SERIES",Canal correto\nhttps://media.example/u/p/3.ts\n#EXTINF:-1 group-title="Netflix",Conteúdo ambíguo\nhttps://media.example/opaque',
      s,
    );
    s.importReport.stored = s.importReport.counts;
    await db.sources.put(s);
    await replaceCatalog(s.id, rows);
    await useStore.getState().load();
  });
  await page.reload();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("Filme correto");
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("História");
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  await page.getByRole("button", { name: /Todos os canais/ }).click();
  await expect(page.locator(".live-channel")).toHaveCount(1);
  await expect(page.locator(".live-channel")).toContainText("Canal correto");
  await page.getByRole("button", { name: "⌕ Pesquisar", exact: true }).click();
  await choose(page.getByLabel("Tipo de conteúdo", { exact: true }), "unknown");
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("NÃO IDENTIFICADO");
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await expect(page.getByRole("button", { name: "Diagnóstico da importação", exact: true })).toHaveCount(0);
});
