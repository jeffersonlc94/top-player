import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { db, replaceCatalog } from "../src/database/db";
import type { Media } from "../src/models";
it("importa catálogo com múltiplos lotes preservando histórico e outras fontes", async () => {
  await db.media.clear();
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
  expect(progress).toEqual([5000, 10000, 12001]);
  expect(await db.media.count()).toBe(12002);
  expect(await db.media.get("large:00042")).toMatchObject({
    favorite: true,
    position: 5000,
    added: 1,
  });
  expect(await db.media.get("large:99999")).toBeUndefined();
  expect(await db.media.get("other:item")).toBeDefined();
});
