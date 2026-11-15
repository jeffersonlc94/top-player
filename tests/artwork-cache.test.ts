import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { db, loadCatalog, replaceCatalog } from "../src/database/db";
import {
  cachedImage,
  imageCacheRevision,
  invalidateImage,
  resetImageCache,
  subscribeImageCache,
} from "../src/cache/images";
import { defaults } from "../src/models";
import { useStore } from "../src/app/store";

test("capa antiga continua persistida; consumidores compartilham download mesmo saindo da tela", async () => {
  await db.images.clear();
  const fetcher = vi.fn(
    async () =>
      new Response(new Blob(["image"], { type: "image/png" }), {
        headers: { "Content-Type": "image/png" },
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    const first = new AbortController();
    const one = cachedImage(
      "https://images.example/one.png",
      first.signal,
      1048576,
    );
    first.abort();
    const two = cachedImage(
      "https://images.example/one.png",
      new AbortController().signal,
      1048576,
    );
    expect(await one).toBe(await two);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await db.images.update("https://images.example/one.png", { fetched: 1 });
    await cachedImage(
      "https://images.example/one.png",
      new AbortController().signal,
      1048576,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("uma capa genérica antiga não encobre a capa original salva no catálogo", async () => {
  const good = "https://images.example/serie.jpg";
  const media = {
    id: "legacy-poster",
    sourceId: "legacy",
    externalId: "42",
    title: "Fúria",
    kind: "series" as const,
    category: "Séries",
    image: good,
    added: 0,
  };
  await replaceCatalog(media.sourceId, [media]);
  await db.media.put({
    ...media,
    image: "https://images.example/Zumba.jpg",
    artworkChecked: 1,
    favorite: true,
    position: 12345,
  });
  const loaded = (await loadCatalog()).find((row) => row.id === media.id);
  expect(loaded).toMatchObject({
    image: good,
    favorite: true,
    position: 12345,
  });
});

test("uma consulta em lote atrasada preserva uma capa encontrada em paralelo", async () => {
  const item = {
    id: "race",
    sourceId: "race",
    externalId: "42",
    title: "Filme",
    kind: "movie" as const,
    category: "Filmes",
    added: 0,
  };
  const resolved = {
    ...item,
    image: "https://images.example/resolved.jpg",
    favorite: true,
  };
  useStore.setState({ items: [item] });
  await db.media.put(resolved);
  try {
    await useStore.getState().enrich([
      {
        item,
        artworkOnly: true,
        changes: { image: "https://images.example/from-catalog.jpg" },
      },
    ]);
    expect(await db.media.get(item.id)).toEqual(resolved);
  } finally {
    useStore.setState({ items: [] });
  }
});

test("remove a capa ilegível e recarrega imagens sem alterar dados pessoais", async () => {
  const url = "https://images.example/recover.png";
  const signal = new AbortController().signal;
  const media = {
    id: "saved",
    sourceId: "source",
    externalId: "42",
    title: "Filme",
    kind: "movie" as const,
    category: "Filmes",
    favorite: true,
    position: 12345,
    lastWatched: 123456,
    added: 0,
  };
  await db.media.put(media);
  await db.settings.put({ id: "main", value: defaults });
  await db.images.put({ url, touched: 0, size: 3, blob: new Blob(["bad"]) });
  const fetcher = vi.fn(
    async () =>
      new Response("fresh", { headers: { "Content-Type": "image/png" } }),
  );
  vi.stubGlobal("fetch", fetcher);
  const listener = vi.fn();
  const unsubscribe = subscribeImageCache(listener);
  try {
    expect(await (await cachedImage(url, signal, 1048576)).text()).toBe("bad");
    await invalidateImage(url);
    expect(await (await cachedImage(url, signal, 1048576)).text()).toBe(
      "fresh",
    );
    const before = imageCacheRevision();
    await resetImageCache();
    expect(imageCacheRevision()).toBe(before + 1);
    expect(listener).toHaveBeenCalledOnce();
    expect(await db.images.count()).toBe(0);
    await cachedImage(url, signal, 1048576);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await db.media.get(media.id)).toEqual(media);
    expect((await db.settings.get("main"))?.value).toEqual(defaults);
  } finally {
    unsubscribe();
    vi.unstubAllGlobals();
  }
});

test("prefetch cancelado interrompe o download que perdeu prioridade", async () => {
  const background = new AbortController();
  const url = "https://images.example/prefetch-cancel.png";
  let signalSeen: AbortSignal | undefined;
  const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
    signalSeen = options.signal || undefined;
    return new Promise<Response>((_resolve, reject) => {
      signalSeen?.addEventListener("abort", () =>
        reject(new DOMException("Abort", "AbortError")),
      );
    });
  });
  vi.stubGlobal("fetch", fetcher);
  try {
    const pending = cachedImage(url, background.signal, 1048576, false);
    const rejected = expect(pending).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    background.abort();
    await rejected;
    expect(signalSeen?.aborted).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
