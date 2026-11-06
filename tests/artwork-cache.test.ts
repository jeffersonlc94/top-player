import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "../src/database/db";
import { cachedImage, imageCacheManager } from "../src/cache/images";
import { PrivateStorage } from "../manager/src/storage";
import { createArtworkCache } from "../manager/src/artwork";

test("capa antiga continua persistida; consumidores compartilham download mesmo saindo da tela", async () => {
  imageCacheManager("");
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

test("cache do painel bloqueia destinos privados e mantém fila limitada", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "top-artwork-test-"));
  const storage = new PrivateStorage(directory);
  await storage.init();
  const cache = await createArtworkCache(storage);
  try {
    await expect(cache.get("http://127.0.0.1/private.png")).rejects.toThrow(
      /privado/,
    );
    expect(() => cache.get("file:///private.png")).toThrow();
    const status = cache.warm(
      Array.from(
        { length: 31000 },
        (_, i) => `https://images.example/${i}.png`,
      ),
      true,
    );
    expect(status.queued).toBe(30000);
    expect(status.active).toBe(0);
  } finally {
    cache.close();
    await rm(directory, { recursive: true, force: true });
  }
});
