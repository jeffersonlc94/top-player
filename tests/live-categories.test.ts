import { test, expect } from "vitest";
import { classify, normalizeMedia } from "../src/models/catalog";
test("categorias 24 horas e canais continuam ao vivo mesmo contendo séries ou animes", () => {
  for (const category of [
    "24HS: ANIME",
    "24HS: SERIES",
    "24 HORAS: SÉRIES",
    "24/7: ANIMES",
    "CANAIS FILMES E SERIES",
  ]) {
    expect(
      classify("Anime S01E02", category, "https://media.example/123", "series"),
    ).toBe("live");
    const item = normalizeMedia({
      id: "old",
      sourceId: "source",
      externalId: "1",
      title: "Anime S01E02",
      kind: "series",
      category,
      url: "https://media.example/123",
      season: 1,
      episode: 2,
      series: "Anime",
      added: 0,
    });
    expect(item.kind).toBe("live");
    expect(item.episode).toBeUndefined();
    expect(item.series).toBeUndefined();
  }
  expect(
    classify("Anime S01E02", "ANIMES", "https://media.example/series/1.mkv"),
  ).toBe("series");
});
