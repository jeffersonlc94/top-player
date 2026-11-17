import { test, expect } from "@playwright/test";

test("capa com cache ilegível volta a carregar quando o fetch é bloqueado", async ({
  page,
}) => {
  const url = "https://artwork.example/capa.png";
  await page.route(url, (route) =>
    route.request().resourceType() !== "image"
      ? route.abort("blockedbyresponse")
      : route.fulfill({
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1kAAAAASUVORK5CYII=",
            "base64",
          ),
        }),
  );
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async (image) => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "poster",
      name: "Fonte",
      type: "direct",
      kind: "movie",
      url: "https://media.example/video.mp4",
      enabled: true,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.put({
      id: "poster-film",
      sourceId: "poster",
      externalId: "42",
      kind: "movie",
      title: "Filme com capa",
      category: "Filmes",
      image,
      added: 1,
    });
    const blob = new Blob(["imagem corrompida"], { type: "image/png" });
    await db.images.put({
      url: image,
      blob,
      size: blob.size,
      touched: Date.now(),
    });
    await useStore.getState().load();
  }, url);
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await page.locator(".catalog-categories button").first().click();
  const cover = page.locator(".card img").first();
  await expect(cover).toHaveAttribute("src", url);
  await expect
    .poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1);
  await expect
    .poll(() =>
      page.evaluate(async (image) => {
        const { db } = await import("/src/database/db.ts" as string);
        return !!(await db.images.get(image));
      }, url),
    )
    .toBe(false);
});

test("buscar filmes em categorias não consulta detalhes antecipadamente", async ({
  page,
}) => {
  const details: string[] = [];
  await page.route("https://priority.example/player_api.php?*", (route) => {
    const id = new URL(route.request().url()).searchParams.get("vod_id");
    if (id) details.push(id);
    return route.fulfill({
      json: id
        ? { info: { cover: "https://priority.example/" + id + ".jpg" } }
        : [],
    });
  });
  await page.route("https://priority.example/*.jpg", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "priority",
      name: "Fonte",
      type: "xtream",
      kind: "movie",
      url: "https://priority.example",
      enabled: true,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.bulkPut(
      ["1", "2", "3", "4"].map((id) => ({
        id,
        externalId: id,
        sourceId: "priority",
        kind: "movie",
        title: "Filme " + id,
        category: "Filmes",
        added: Number(id),
        ...(Number(id) > 2
          ? { image: "https://priority.example/" + id + ".jpg" }
          : {}),
      })),
    );
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▣ Filmes", exact: true }).click();
  await expect(page.locator(".card")).toHaveCount(4);
  await page.waitForTimeout(850);
  expect(details).toEqual([]);
  await page.locator(".card").last().click();
  await expect.poll(() => details).toEqual(["1"]);
});

test("primeira importação bloqueia a biblioteca até salvar e permite repetir após falha", async ({
  page,
}) => {
  let attempts = 0;
  let fail!: () => void;
  const first = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route("https://initial.example/playlist.m3u", async (route) => {
    if (++attempts === 1) {
      await first;
      return route.fulfill({ status: 503, body: "" });
    }
    return route.fulfill({
      contentType: "text/plain",
      body: '#EXTM3U\n#EXTINF:-1 group-title="FILMES",Filme novo\nhttps://initial.example/movie/u/p/42.mp4',
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Gerenciar fontes", exact: true })
    .click();
  await page.getByRole("button", { name: "+ Adicionar fonte" }).click();
  await page.getByLabel("Nome da lista").fill("Primeira lista");
  await page
    .getByLabel("URL", { exact: true })
    .fill("https://initial.example/playlist.m3u");
  await page.getByRole("button", { name: "Salvar e importar" }).click();
  await expect(
    page.getByRole("button", { name: "Cancelar importação" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Navegação principal" }),
  ).toHaveCount(0);
  fail();
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByText("1 itens importados")).toBeVisible();
  await page.getByRole("button", { name: "▣ Filmes" }).click();
  await expect(
    page.locator(".card").filter({ hasText: "Filme novo" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Navegação principal" }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});

test("usa a biblioteca salva enquanto atualiza apenas a fonte vencida", async ({
  page,
}) => {
  const downloads: string[] = [];
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("https://interval.example/*.m3u", async (route) => {
    downloads.push(new URL(route.request().url()).pathname);
    await pending;
    return route.fulfill({
      contentType: "text/plain",
      body: '#EXTM3U\n#EXTINF:-1 group-title="FILMES",Título atualizado\nhttps://interval.example/movie/u/p/2.mp4',
    });
  });
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const saved = Date.now() - 2 * 3600000;
    await db.sources.bulkPut(
      ["due", "manual", "fresh"].map((id) => ({
        id,
        name: id,
        type: "m3u",
        kind: "movie",
        url: "https://interval.example/" + id + ".m3u",
        enabled: true,
        interval: id === "manual" ? 0 : 1,
        updated: id === "fresh" ? Date.now() : saved,
      })),
    );
    await db.media.put({
      id: "due:old",
      sourceId: "due",
      externalId: "1",
      kind: "movie",
      title: "Título salvo",
      category: "Filmes",
      added: 1,
      favorite: true,
      position: 15000,
    });
  });
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Navegação principal" }),
  ).toBeVisible();
  await expect.poll(() => downloads).toEqual(["/due.m3u"]);
  await page.getByRole("button", { name: "▣ Filmes" }).click();
  await expect(
    page.locator(".card").filter({ hasText: "Título salvo" }),
  ).toBeVisible();
  finish();
  await expect(
    page.locator(".card").filter({ hasText: "Título atualizado" }),
  ).toBeVisible();
  expect(downloads).toEqual(["/due.m3u"]);
});

test("Séries recupera capa visível pelo catálogo sem abrir detalhes", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("https://visible-art.example/player_api.php?*", (route) => {
    const action = new URL(route.request().url()).searchParams.get("action")!;
    requests.push(action);
    return route.fulfill({
      json: [
        {
          series_id: 42,
          name: "Contagem Regressiva",
          cover: "https://visible-art.example/cover.jpg",
        },
      ],
    });
  });
  await page.route("https://visible-art.example/cover.jpg", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1kAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "visible",
      type: "xtream",
      name: "Visível",
      kind: "series",
      url: "https://visible-art.example",
      enabled: true,
      interval: 0,
      updated: Date.now(),
    });
    await db.media.put({
      id: "visible:series:42",
      sourceId: "visible",
      externalId: "42",
      title: "Contagem Regressiva",
      category: "Prime Video",
      kind: "series",
      added: 1,
    });
    await useStore.getState().load();
  });
  await page.getByRole("button", { name: "▤ Séries", exact: true }).click();
  const cover = page
    .locator(".card")
    .filter({ hasText: "Contagem Regressiva" })
    .locator("img");
  await expect
    .poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1);
  expect(requests).toEqual(["get_series"]);
});

for (const [kind, label] of [["movie", "▣ Filmes"], ["series", "▤ Séries"]]) {
  test("seta para baixo leva à paginação em " + kind, async ({ page }) => {
    await page.addInitScript(() => Object.assign(window, { tizen: {} }));
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Navegação principal" })).toBeVisible();
    await page.evaluate(async (kind) => {
      const { db } = await import("/src/database/db.ts" as string);
      const { useStore } = await import("/src/app/store.ts" as string);
      await db.sources.put({ id: "pagination", name: "Teste", type: "direct", kind,
        url: "https://media.example/video.mp4", interval: 0, enabled: true, updated: Date.now() });
      await db.media.bulkPut(Array.from({ length: 37 }, (_, i) => ({
        id: "page:" + i, sourceId: "pagination", kind, externalId: String(i),
        title: "Título " + i, category: "Categoria " + String(i).padStart(2, "0"), added: 100 - i,
      })));
      await useStore.getState().load();
    }, kind);
    await page.getByRole("button", { name: label, exact: true }).click();
    const brand = page.locator(".catalog-brand");
    await expect(brand).toContainText("TOP PLAYER");
    await expect(page.locator(".catalog-toolbar .eyebrow")).toHaveCount(0);
    await expect(page.locator(".card").first().locator(".badge")).toBeHidden();
    await expect(page.getByRole("button", { name: "Continuar assistindo", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Categoria 00 1", exact: true })).toBeInViewport({ ratio: 1 });
    const layoutPositions = () => page.locator(".topline, .catalog-header, .catalog-categories").evaluateAll(
      (elements) => elements.map((element) => element.getBoundingClientRect().top),
    );
    const next = page.getByRole("button", { name: "Próxima →", exact: true });
    await expect(next).not.toBeInViewport();
    await expect(page.locator(".card").nth(5)).toBeInViewport({ ratio: 0.6 });
    const firstCard = page.locator(".card").first();
    await page.locator(".card").nth(5).focus();
    await page.keyboard.press("ArrowUp");
    await expect(firstCard).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("combobox", { name: "Ordenação" })).toBeFocused();
    const initialPositions = await layoutPositions();
    await page.locator(".card").last().focus();
    await page.keyboard.press("ArrowDown");
    await expect(next).toBeFocused();
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".card").nth(30)).toBeInViewport({ ratio: 0.25 });
    await expect.poll(() => page.locator(".catalog-results").evaluate((results) => results.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await layoutPositions()).toEqual(initialPositions);
    expect(await page.locator(".category-scroll").evaluate((list) => list.scrollTop)).toBe(0);
    await expect(page.locator(".topline")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".catalog-header")).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => {
      const topline = document.querySelector(".topline")!.getBoundingClientRect();
      const catalogHeader = document.querySelector(".catalog-header")!.getBoundingClientRect();
      return catalogHeader.left - topline.right;
    })).toBeGreaterThanOrEqual(0);
    await page.keyboard.press("ArrowDown");
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Página 2 de 2")).toBeVisible();
    await expect(page.locator(".card").first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    const previous = page.getByRole("button", { name: "← Anterior", exact: true });
    await expect(previous).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(previous).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Página 1 de 2")).toBeVisible();
    await expect(page.locator(".card").first()).toBeFocused();
    const category = page.getByRole("button", { name: "Categoria 00 1", exact: true });
    await category.click();
    const searchButton = page.locator(".catalog-categories").getByRole("button", { name: "⌕ Pesquisar", exact: true });
    await searchButton.click();
    const search = page.getByRole("textbox", { name: "Pesquisar títulos" });
    await expect(search).toBeFocused();
    await page.keyboard.press("Enter");
    const keyboard = page.locator(".keyboard-layer");
    await expect(keyboard).toBeVisible();
    await expect(search).toHaveJSProperty("readOnly", true);
    await keyboard.getByRole("button", { name: "a", exact: true }).click();
    await page.evaluate(() => {
      for (const repeat of [false, true]) {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", {
          keyCode: 10009, bubbles: true, cancelable: true, repeat,
        }));
      }
    });
    await expect(keyboard).toBeHidden();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("a");
    await expect(category).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".card")).toHaveCount(0);
    await page.evaluate(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", {
        keyCode: 10009, bubbles: true, cancelable: true,
      }));
    });
    await expect(search).toBeHidden();
    await expect(searchButton).toBeFocused();
    await expect(category).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".card").first()).toBeVisible();
  });
}
