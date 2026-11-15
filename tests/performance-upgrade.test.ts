import "fake-indexeddb/auto";
import { test, expect, vi, beforeEach } from "vitest";
import { db, replaceCatalog, loadCatalog } from "../src/database/db";
import { useStore } from "../src/app/store";
import { parseM3U } from "../src/providers/M3UProvider";
import { responseLines } from "../src/providers/importing";
import { SamsungAvPlayAdapter } from "../src/player/SamsungAvPlayAdapter";
import type { Media, Source } from "../src/models";
const source: Source = {
  id: "perf",
  name: "Teste",
  type: "m3u",
  url: "https://media.example/list",
  kind: "live",
  enabled: true,
  allowHttp: false,
  interval: 0,
};
const media = (i: number): Media => ({
  id: "perf:" + i,
  sourceId: "perf",
  externalId: String(i),
  title: "Item " + i,
  kind: "movie",
  category: "Teste",
  added: 1,
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([db.media.clear(), db.catalog.clear(), db.sources.clear()]);
});
test("210 mil registros: progresso persiste sem trocar o catálogo ou notificar a biblioteca", async () => {
  const items = Array.from({ length: 210000 }, (_, i) => media(i));
  useStore.setState({ items });
  const changed = vi.fn(),
    unsubscribe = useStore.subscribe(changed);
  await Promise.all([
    useStore
      .getState()
      .saveProgress(items[42], { position: 5000, lastWatched: 1 }),
    useStore
      .getState()
      .saveProgress(items[42], { position: 10000, lastWatched: 2 }),
  ]);
  unsubscribe();
  expect(useStore.getState().items).toBe(items);
  expect(changed).not.toHaveBeenCalled();
  expect(await db.media.get(items[42].id)).toMatchObject({
    position: 10000,
    lastWatched: 2,
  });
});
test("cache publica o primeiro lote antes de completar a biblioteca", async () => {
  await replaceCatalog(
    "perf",
    Array.from({ length: 12001 }, (_, i) => media(i)),
  );
  const counts: number[] = [];
  const result = await loadCatalog((rows, complete) => {
    counts.push(rows.length);
    if (!complete) expect(rows.length).toBeLessThan(12001);
  });
  expect(counts[0]).toBeGreaterThan(0);
  expect(counts[0]).toBeLessThan(12001);
  expect(counts[counts.length - 1]).toBe(12001);
  expect(result).toHaveLength(12001);
});
test("falha ao gravar novo catálogo reverte a limpeza das sobreposições e mantém o cache anterior", async () => {
  await replaceCatalog("perf", [media(1)]);
  await db.media.put({ ...media(9), favorite: true });
  vi.spyOn(db.catalog, "bulkPut").mockRejectedValueOnce(
    Error("QuotaExceededError"),
  );
  await expect(replaceCatalog("perf", [media(2)])).rejects.toThrow();
  expect((await loadCatalog()).map((m) => m.id).sort()).toEqual([
    "perf:1",
    "perf:9",
  ]);
  expect((await db.media.get("perf:9"))?.favorite).toBe(true);
});
test("M3U lê bytes fragmentados, descobre EPG e publica lotes sem perder UTF-8", async () => {
  const text =
    '#EXTM3U x-tvg-url="https://media.example/epg"\n' +
    Array.from(
      { length: 1100 },
      (_, i) =>
        `#EXTINF:-1 group-title="Notícias",Canal ação ${i}\nhttps://media.example/live/${i}.ts`,
    ).join("\n");
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  const response = new Response(
    new ReadableStream({
      pull(c) {
        if (offset >= bytes.length) {
          c.close();
          return;
        }
        c.enqueue(bytes.slice(offset, offset + 113));
        offset += 113;
      },
    }),
  );
  const s = { ...source };
  const batches: number[] = [];
  const rows = await parseM3U(responseLines(response), s, {
    onBatch: (b) => batches.push(b.length),
  });
  expect(rows).toHaveLength(1100);
  expect(rows[0].title).toBe("Canal ação 0");
  expect(s.epg).toBe("https://media.example/epg");
  expect(batches).toContain(1000);
});
test("cancelamento interrompe ingestão antes de completar os registros", async () => {
  const controller = new AbortController();
  const text =
    "#EXTM3U\n" +
    Array.from(
      { length: 3000 },
      (_, i) => `#EXTINF:-1,C${i}\nhttps://media.example/${i}.ts`,
    ).join("\n");
  await expect(
    parseM3U(text, source, {
      signal: controller.signal,
      onBatch: () => controller.abort(),
    }),
  ).rejects.toThrow();
});
test("AVPlay descobre faixas tardias e ignora callbacks depois de descarte", async () => {
  let listener: any,
    tracks: any[] = [];
  let state = "NONE";
  const callback = vi.fn(),
    end = vi.fn();
  const api = {
    open() {
      state = "IDLE";
    },
    getState: () => state,
    setDisplayRect() {},
    setDisplayMethod() {},
    setListener(l: any) {
      listener = l;
    },
    setBufferingParam() {},
    prepareAsync(ok: () => void) {
      state = "READY";
      ok();
    },
    play() {
      state = "PLAYING";
    },
    stop() {
      state = "IDLE";
    },
    close() {
      state = "NONE";
    },
    getTotalTrackInfo: () => tracks,
    setSilentSubtitle() {},
  };
  vi.stubGlobal("window", { webapis: { avplay: api } });
  const adapter = new SamsungAvPlayAdapter({
    initialBuffer: 0,
    resumeBuffer: 0,
    live: true,
    onStatus() {},
    onError() {},
    onEnd: end,
    onTracks: callback,
  });
  await adapter.open("https://media.example/live.ts");
  tracks = [{ type: "AUDIO", index: 1, extra_info: '{"language":"pt-BR"}' }];
  listener.oncurrentplaytime(1000);
  expect(callback).toHaveBeenLastCalledWith(tracks);
  adapter.dispose();
  listener.onstreamcompleted();
  expect(end).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
