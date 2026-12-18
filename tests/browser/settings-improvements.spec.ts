import { test, expect, type Page, type Locator } from "@playwright/test";

async function enterPin(page: Page, field: Locator, value: string) {
  await field.click();
  await page.getByRole("group", { name: "Teclado numérico do PIN" }).getByRole("button", { name: "Limpar" }).click();
  await field.pressSequentially(value);
}

async function openSettings(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
}
async function back(page: Page) {
  await page.evaluate(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", {
      keyCode: 10009, bubbles: true, cancelable: true,
    }));
  });
}
test("legendas retornam pela paleta e seletor sem ir à Home", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  await page.getByRole("combobox", { name: "Fonte", exact: true }).click();
  await back(page);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Suas legendas" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir paleta de cores" }).first().click();
  await back(page);
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "Suas legendas" })).toBeVisible();
  await back(page);
  const tab = page.getByRole("button", { name: "Legendas", exact: true });
  await expect(tab).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Listas IPTV", exact: true })).toBeFocused();
});
test("TMDB exige token e armazenamento remove diagnósticos da interface", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "TMDB", exact: true }).click();
  const toggle = page.getByRole("switch", { name: "Consultar o TMDB ao abrir detalhes" });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole("status").filter({ hasText: "Para ativar o TMDB" })).toBeVisible();
  await page.getByRole("button", { name: "Armazenamento", exact: true }).click();
  await expect(page.getByRole("button", { name: /Log de falhas|Diagnóstico de carregamento/ })).toHaveCount(0);
});
test("Device Key troca o PIN usado pelo pareamento", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Dispositivo", exact: true }).click();
  const previous = await page.evaluate(() => localStorage.getItem("top-player:device-pin"));
  await expect(page.getByLabel("Nova Device Key (4 números)")).toHaveCount(0);
  await page.getByRole("button", { name: "Redefinir Device Key", exact: true }).click();
  const current = await page.evaluate(() => localStorage.getItem("top-player:device-pin"));
  expect(current).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  expect(current).not.toBe(previous);
  await expect(page.locator(".device-info")).toContainText(current!.slice(0, 4) + "-" + current!.slice(4));
  await page.reload();
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Dispositivo", exact: true }).click();
  await expect(page.locator(".device-info")).toContainText(current!.slice(0, 4) + "-" + current!.slice(4));
});
test("teste M3U não salva nem importa e Voltar fecha primeiro o cadastro", async ({ page }) => {
  let fail = false;
  await page.route("https://provider.example/list.m3u", (route) => route.fulfill({
    body: fail ? "<html>Erro</html>" : "#EXTM3U\n#EXTINF:-1,Canal\nhttps://provider.example/live.ts\n",
  }));
  await openSettings(page);
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar fonte" }).click();
  await page.getByLabel("Nome da lista", { exact: true }).fill("Teste");
  await page.getByLabel("URL", { exact: true }).fill("https://provider.example/list.m3u");
  await page.getByRole("button", { name: "Testar conexão", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Conexão confirmada" })).toBeVisible();
  await expect(page.locator(".connection-feedback")).toBeInViewport({ ratio: 1 });
  fail = true;
  await page.getByRole("button", { name: "Testar conexão", exact: true }).click();
  await expect(page.locator(".connection-feedback")).toContainText("Falha na conexão.");
  await expect(page.locator(".connection-feedback")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    return db.sources.count();
  })).toBe(0);
  await back(page);
  await expect(page.getByRole("heading", { name: "Nova fonte" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fontes de conteúdo" })).toBeVisible();
});
test("licenças completas rolam pelo controle e Voltar restaura o foco", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Sobre", exact: true }).click();
  await page.getByRole("button", { name: "Licença de terceiros", exact: true }).click();
  const text = page.getByLabel("Texto completo das licenças");
  await expect(text).toContainText("react");
  await expect(text).toContainText("dexie");
  await text.focus();
  await page.keyboard.press("ArrowDown");
  expect(await text.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await back(page);
  await expect(page.getByRole("button", { name: "Licença de terceiros", exact: true })).toBeFocused();
});
test("controle dos pais exige PIN para liberar e desativar", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Controle dos pais", exact: true }).click();
  await page.getByRole("switch", { name: "Ativar controle dos pais" }).click();
  await enterPin(page, page.getByLabel("Novo PIN (4 números)"), "1234");
  await page.getByRole("button", { name: "Salvar PIN", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Controle dos pais" })).not.toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "parental", name: "Teste", type: "direct", url: "https://provider.example/video.mp4",
      enabled: true, updated: Date.now(), interval: 0, kind: "movie" });
    await db.media.bulkPut([
      { id: "safe", sourceId: "parental", externalId: "safe", title: "Livre", kind: "movie", category: "Drama", added: 1 },
      { id: "adult", sourceId: "parental", externalId: "adult", title: "Restrito", kind: "movie", category: "Adultos", added: 2 },
    ]);
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await page.getByRole("button", { name: "Desbloquear controle dos pais" }).click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(2);
  await page.getByRole("button", { name: "Bloquear controle dos pais" }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Controle dos pais", exact: true }).click();
  await page.getByRole("switch", { name: "Ativar controle dos pais" }).click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "0000");
  await page.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "PIN incorreto" })).toBeVisible();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByRole("switch", { name: "Ativar controle dos pais" })).not.toBeChecked();
  const toggle = page.getByRole("switch", { name: "Ativar controle dos pais" });
  await toggle.click();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(toggle).toBeChecked();
});

test("Favoritos organiza canais, filmes e séries por tipo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "☆ Favoritos", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "favorites", name: "Teste", type: "direct", enabled: true,
      url: "https://provider.example/test", updated: Date.now(), interval: 0, kind: "live" });
    await db.media.bulkPut(["live", "movie", "series"].map((kind) => ({
      id: kind, sourceId: "favorites", externalId: kind, title: kind,
      kind, favorite: true, category: "Categoria", added: 1, url: "https://provider.example/test",
    })));
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "☆ Favoritos", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(3);
  await page.locator(".catalog-categories").getByRole("button", { name: "Filmes 1", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("movie");
});

test("vencimento é consultado automaticamente e reutilizado", async ({ page }) => {
  let calls = 0;
  let fail = false;
  await page.route("https://provider.example/player_api.php?**", (route) => {
    calls++;
    if (fail) return route.fulfill({ status: 503, body: "Unavailable" });
    return route.fulfill({ json: { user_info: { auth: 1, exp_date: String(Math.floor(Date.now() / 1000) + 86400) } } });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "⚙ Configurações", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    await db.sources.put({ id: "expiration", name: "Minha lista", type: "xtream", enabled: true,
      url: "https://provider.example", username: "user", password: "password",
      updated: Date.now(), interval: 0, kind: "live" });
  });
  await page.reload();
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await expect(page.getByText("Sua lista vence nos próximos 7 dias. Consulte o provedor para renovar.")).toBeVisible();
  expect(calls).toBe(1);
  await page.reload();
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await expect(page.getByText(/Vence em/)).toBeVisible();
  expect(calls).toBe(1);
  const expiry = await page.getByText(/Vence em/).textContent();
  fail = true;
  await page.getByRole("button", { name: "Consultar vencimento" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Não foi possível consultar o vencimento" })).toBeVisible();
  await expect(page.getByText(expiry!, { exact: true })).toBeVisible();
});

test("Voltar ao vivo reabre o canal pausado na transmissão atual", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { value: "NONE", opens: 0 };
    Object.assign(window, { liveProbe: state, webapis: { avplay: {
      open() { state.opens++; state.value = "IDLE"; },
      getState() { return state.value; },
      setDisplayRect() {}, setDisplayMethod() {}, setListener() {}, setBufferingParam() {},
      setSilentSubtitle() {}, getTotalTrackInfo() { return []; },
      prepareAsync(success: () => void) { state.value = "READY"; success(); },
      play() { state.value = "PLAYING"; },
      pause() { state.value = "PAUSED"; },
      stop() { state.value = "READY"; },
      close() { state.value = "NONE"; },
      getCurrentTime() { return 0; },
      getDuration() { return 0; },
    } } });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "◉ TV ao Vivo", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "live-test", name: "Teste", type: "direct",
      url: "https://provider.example/live.ts", enabled: true, updated: Date.now(), interval: 0, kind: "live" });
    await db.media.put({ id: "channel", sourceId: "live-test", externalId: "channel", title: "Canal teste",
      kind: "live", category: "Notícias", url: "https://provider.example/live.ts", added: 0 });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "◉ TV ao Vivo", exact: true }).click();
  await page.getByRole("button", { name: /Todos os canais/ }).click();
  await page.locator(".live-channel").first().click();
  await page.getByRole("button", { name: "⛶ Tela cheia", exact: true }).click();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Voltar ao vivo", exact: true })).toBeVisible();
  const opened = await page.evaluate(() => (window as any).liveProbe.opens);
  await page.getByRole("button", { name: "Voltar ao vivo", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).liveProbe.opens)).toBe(opened + 1);
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
});

test("PIN usa números na mesma janela sem abrir outro teclado", async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { tizen: {} }));
  await openSettings(page);
  await page.getByRole("button", { name: "Controle dos pais", exact: true }).click();
  await page.getByRole("switch", { name: "Ativar controle dos pais" }).click();
  const field = page.getByLabel("Novo PIN (4 números)");
  await field.focus();
  await page.keyboard.press("Enter");
  const keyboard = page.getByRole("group", { name: "Teclado numérico do PIN" });
  await expect(page.getByRole("dialog", { name: "Teclado", exact: true })).toHaveCount(0);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(keyboard.getByRole("button", { name: "7", exact: true })).toBeVisible();
  for (const column of [["0", "1", "4", "7"], ["Apagar", "2", "5", "8"], ["Limpar", "3", "6", "9"]]) {
    await keyboard.getByRole("button", { name: column[0], exact: true }).focus();
    for (const digit of column.slice(1)) {
      await page.keyboard.press("ArrowUp");
      await expect(keyboard.getByRole("button", { name: digit, exact: true })).toBeFocused();
    }
    for (const digit of column.slice(0, -1).reverse()) {
      await page.keyboard.press("ArrowDown");
      await expect(keyboard.getByRole("button", { name: digit, exact: true })).toBeFocused();
    }
  }
  expect(await keyboard.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return !!document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest(".parental-dialog");
  })).toBe(true);
  await keyboard.getByRole("button", { name: "7", exact: true }).click();
  await expect(field).toHaveValue("7");
  await page.screenshot({ path: test.info().outputPath("pin-inline.png") });
  await back(page);
  await expect(keyboard).not.toBeVisible();
  await expect(page.getByRole("switch", { name: "Ativar controle dos pais" })).toBeFocused();
});

test("configurações de legenda rolam dentro do painel mantendo cabeçalho e menu", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("button", { name: "Legendas", exact: true }).click();
  const positions = () => page.locator(".topline, .settings-screen > header, .settings-tabs").evaluateAll(
    (elements) => elements.map((element) => element.getBoundingClientRect().top),
  );
  const initial = await positions();
  const preview = page.getByRole("img", { name: "Prévia da legenda" });
  await preview.focus();
  await expect.poll(() => page.locator(".settings-content").evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await positions()).toEqual(initial);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const checkbox = page.getByRole("switch", { name: "Exibir legendas disponíveis no conteúdo" });
  await checkbox.focus();
  await expect(checkbox).toBeInViewport({ ratio: 1 });
  expect(await positions()).toEqual(initial);
  for (let cycle = 0; cycle < 2; cycle++) {
    await preview.focus();
    for (let step = 0; step < 30; step++) await page.keyboard.press("ArrowUp");
    await expect(checkbox).toBeFocused();
    await expect(page.getByRole("heading", { name: "Suas legendas" })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.locator(".settings-content").evaluate((element) => element.scrollTop)).toBe(0);
    expect(await positions()).toEqual(initial);
  }
  await page.screenshot({ path: test.info().outputPath("legendas-topo.png") });
});

test("saída compacta e filme com progresso foca Continuar de onde parou", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "▣ Filmes", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const exit = page.getByRole("dialog", { name: "Sair", exact: true });
  await expect(exit).toBeVisible();
  expect((await exit.boundingBox())!.width).toBeLessThan(700);
  await page.getByRole("button", { name: "Continuar aqui" }).click();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({ id: "resume", name: "Teste", type: "direct",
      url: "https://provider.example/movie.mp4", enabled: true, updated: Date.now(), interval: 0, kind: "movie" });
    await db.media.put({ id: "resume-movie", sourceId: "resume", externalId: "resume", title: "Filme em andamento",
      kind: "movie", category: "Drama", url: "https://provider.example/movie.mp4", added: 0, position: 45000 });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".card").first().click();
  await expect(page.getByRole("button", { name: "Continuar de onde parou", exact: true })).toBeFocused();
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Continuar de onde parou", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Assistir do início", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "☆ Favoritar", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("button", { name: "Assistir do início", exact: true })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("button", { name: "Continuar de onde parou", exact: true })).toBeFocused();
  }
});

test("pastas bloqueadas pedem PIN sem bloquear nomes iguais de outra lista ou seção", async ({ page }) => {
  await openSettings(page);
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.bulkPut(["A", "B"].map((id) => ({
      id, name: "Lista " + id, type: "direct", url: "https://provider.example/video.mp4",
      enabled: true, updated: Date.now(), interval: 0, kind: "movie",
    })));
    await db.media.bulkPut([
      { id: "movieA", sourceId: "A", externalId: "1", title: "Filme A", kind: "movie", category: "Drama", added: 1 },
      { id: "movieB", sourceId: "B", externalId: "1", title: "Filme B", kind: "movie", category: "Drama", added: 1 },
      { id: "seriesA", sourceId: "A", externalId: "1", title: "Série A", kind: "series", category: "Drama", added: 1 },
    ]);
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "Controle dos pais", exact: true }).click();
  await page.getByRole("switch", { name: "Ativar controle dos pais", exact: true }).click();
  await enterPin(page, page.getByLabel("Novo PIN (4 números)"), "1234");
  await page.getByRole("button", { name: "Salvar PIN", exact: true }).click();
  await page.getByRole("button", { name: "Escolher pastas bloqueadas" }).click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  const folders = page.locator(".parental-folder-list");
  await folders.locator("label").filter({ hasText: "Lista A" }).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Salvar pastas", exact: true }).click();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".card")).toContainText("Filme B");
  const category = page.locator(".category-scroll button").filter({ hasText: "Drama" });
  await expect(category).toContainText("🔒");
  await category.click();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "0000");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "PIN incorreto" })).toBeVisible();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(2);
  await expect(category).not.toContainText("🔒");
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".category-scroll button").filter({ hasText: "Drama" })).not.toContainText("🔒");
  await page.reload();
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.locator(".category-scroll button").filter({ hasText: "Drama" })).toContainText("🔒");
  await page.getByRole("button", { name: "⚙ Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Controle dos pais", exact: true }).click();
  await page.getByRole("button", { name: "Escolher pastas bloqueadas" }).click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Séries", exact: true }).click();
  await page.locator(".parental-folder-list").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Salvar pastas" }).click();
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(0);
  const seriesFolder = page.locator(".category-scroll button").filter({ hasText: "Drama" });
  await expect(seriesFolder).toContainText("🔒");
  await seriesFolder.click();
  await enterPin(page, page.locator("dialog[open]").getByLabel("PIN atual"), "1234");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(1);
});
