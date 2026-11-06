import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { db } from "../src/database/db";
import { cachedImage } from "../src/cache/images";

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
