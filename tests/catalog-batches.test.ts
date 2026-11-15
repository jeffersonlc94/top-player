import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { db, replaceCatalog, loadCatalog, trimCache } from "../src/database/db";
import type { Media } from "../src/models";
it("importa catálogo com múltiplos lotes preservando histórico e outras fontes", async () => {
  await db.media.clear();
  await db.catalog.clear();
  const make = (n: number): Media => ({
    id: `large:${String(n).padStart(5, "0")}`,
    sourceId: "large",
    externalId: String(n),
    title: `Conteúdo ${n}`,
    kind: "movie",
    category: "Sintéticos",
    added: 100,
  });
  const rows = Array.from({ length: 12001 }, (_, i) => make(i));
  await db.media.bulkPut([
    { ...make(42), favorite: true, position: 5000, lastWatched: 10, added: 1 },
    { ...make(99999), title: "Obsoleto" },
    { ...make(7777), id: "other:item", sourceId: "other" },
  ]);
  const progress: number[] = [];
  await replaceCatalog("large", rows, (done) => progress.push(done));
  expect(progress[0]).toBe(0);
  expect(progress[progress.length - 1]).toBe(rows.length);
  expect(progress.length).toBeGreaterThan(2);
  expect(progress.slice(1).every((done, i) => done > progress[i])).toBe(true);
  expect((await loadCatalog()).length).toBe(12002);
  expect(await db.media.get("large:00042")).toMatchObject({
    favorite: true,
    position: 5000,
    added: 1,
  });
  expect(await db.media.get("large:99999")).toBeUndefined();
  expect(await db.media.get("other:item")).toBeDefined();
  const chunks = await db.catalog.where("sourceId").equals("large").toArray();
  expect(chunks.every((c) => c.compressed)).toBe(true);
  expect(chunks.reduce((sum, c) => sum + c.payload.size, 0)).toBeLessThan(
    new Blob([JSON.stringify(rows)]).size / 3,
  );
  await trimCache(0.5);
  expect((await loadCatalog()).length).toBe(12002);
});
