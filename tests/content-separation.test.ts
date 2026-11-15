import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { parseM3U } from "../src/providers/M3UProvider";
import { episodes, importXtream } from "../src/providers/XtreamProvider";
import { metadataSourceFor, repairEpisodeUrl } from "../src/services/metadata";
import { sharedPosterUrls, usablePoster } from "../src/services/artwork";
import { CLASSIFICATION_VERSION, identifyContent, normalizeMedia } from "../src/models/catalog";
import { db, loadCatalog, replaceCatalog } from "../src/database/db";
import type { Source } from "../src/models";
const source: Source = {
  id: "separation",
  name: "Teste",
  type: "m3u",
  url: "https://media.example/get.php",
  username: "test",
  password: "test",
  kind: "movie",
  enabled: true,
  allowHttp: false,
  interval: 0,
};
beforeEach(async () => {
  await db.media.clear();
  await db.catalog.clear();
  await db.sources.clear();
});
afterEach(() => vi.unstubAllGlobals());
it("prioriza pôster e suprime imagem genérica compartilhada por títulos diferentes", async () => {
  const image = "https://media.example/default.jpg";
  const rows = await parseM3U("#EXTM3U\n" + Array.from({ length: 4 }, (_, index) =>
    `#EXTINF:-1 tvg-logo="${image}" group-title="Filmes",Título ${index}\nhttps://media.example/movie/u/p/${index}.mp4`,
  ).join("\n") + `\n#EXTINF:-1 tvg-logo="${image}" poster="/real.jpg" group-title="Filmes",Outro\nhttps://media.example/movie/u/p/8.mp4`, { ...source });
  const shared = sharedPosterUrls(rows);
  expect(usablePoster(rows[0].image, rows[0].title, shared)).toBeUndefined();
  expect(usablePoster(rows[4].image, rows[4].title, shared)).toBe("https://media.example/real.jpg");
});
it("episódio da API do M3U usa a rota Xtream sem get.php, inclusive ao recuperar o cache", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    episodes: { 1: [{ id: 17, episode_num: 1, container_extension: "mp4", direct_source: "ftp://invalid.example/a" }] },
  }))));
  const bridge = metadataSourceFor(source)!;
  const [episode] = await episodes(bridge, {
    id: "series", externalId: "1", sourceId: source.id, kind: "series",
    title: "Fúria (2026)", category: "Séries", added: 0,
  });
  expect(new URL(episode.url!).pathname).toBe("/series/test/test/17.mp4");
  const old = episode.url!.replace("/series/", "/get.php/series/");
  expect(repairEpisodeUrl(source, episode, old)).toBe(episode.url);
});
it("separa VOD genérico, rotas de CDN e sinais de tipo contraditórios", () => {
  expect(identifyContent("História S01E02", "Netflix", "https://media.example/file.mkv", { "stream-type": "vod" }).kind).toBe("series");
  expect(identifyContent("História S01E02", "Filmes", "https://media.example/movie/u/p/1.mp4").kind).toBe("unknown");
  expect(identifyContent("Longa", "Séries", "https://media.example/series/asset.mp4", { "stream-type": "movie" }).kind).toBe("movie");
  expect(identifyContent("Longa", "Filmes", "https://media.example/series/u/p/1.mp4", { "stream-type": "movie" }).kind).toBe("unknown");
});
it("reavalia do cache um filme Xtream apontando para rota de série", async () => {
  const xtream = { ...source, type: "xtream" as const };
  await db.sources.put(xtream);
  await replaceCatalog(xtream.id, [{
    id: xtream.id + ":movie:17",
    externalId: "17",
    sourceId: xtream.id,
    kind: "movie",
    title: "Título conflitante",
    category: "Filmes",
    classificationVersion: 2,
    url: "https://media.example/series/u/p/17.mkv",
    favorite: true,
    added: 0,
  }]);
  expect(await loadCatalog()).toEqual([expect.objectContaining({
    kind: "unknown",
    favorite: true,
    classification: "conflicting-xtream-route",
  })]);
});
it("M3U combina caminhos, atributos, episódios e formato sem usar o tipo global da fonte", async () => {
  const text =
    "#EXTM3U\n" +
    [
      [
        'group-title="FILMES: DRAMA" group-id="7"',
        "Uma série S01E02",
        "https://media.example/series/a/b/1.mkv",
      ],
      [
        'group-title="SÉRIES: DRAMA" group-id="7"',
        "Um filme",
        "https://media.example/movie/a/b/2.mp4",
      ],
      [
        'group-title="24HS: SERIES" group-id="7"',
        "Programa S01E01",
        "https://media.example/a/b/3.ts",
      ],
      [
        'group-title="Novelas"',
        "Episódio sem padrão",
        "https://media.example/videos/4.mp4",
      ],
      [
        'group-title="Netflix"',
        "Conteúdo ambíguo",
        "https://media.example/videos/5.mkv",
      ],
      [
        'group-title="Aleatório" stream-type="series" series-name="História" season-number="2" episode-number="3"',
        "Parte três",
        "https://media.example/video/6",
      ],
      [
        'group-title="Aleatório"',
        "Sem informações",
        "https://media.example/opaque",
      ],
    ]
      .map(([a, t, u]) => `#EXTINF:-1 ${a},${t}\n${u}`)
      .join("\n");
  const s = { ...source };
  const items = await parseM3U(text, s);
  expect(items.find((m) => m.title === "Uma série S01E02")).toMatchObject({
    kind: "series",
    season: 1,
    episode: 2,
    categoryId: "7",
  });
  expect(items.find((m) => m.title === "Um filme")?.kind).toBe("movie");
  expect(items.find((m) => m.title === "Programa S01E01")).toMatchObject({
    kind: "live",
    series: undefined,
    episode: undefined,
  });
  expect(items.find((m) => m.title === "Episódio sem padrão")?.kind).toBe(
    "series",
  );
  expect(items.find((m) => m.title === "Conteúdo ambíguo")?.kind).toBe(
    "unknown",
  );
  expect(items.find((m) => m.title === "Parte três")).toMatchObject({
    kind: "series",
    series: "História",
    season: 2,
    episode: 3,
  });
  expect(s.importReport?.counts.unknown).toBe(2);
  const keys = items
    .filter((m) => m.categoryId === "7")
    .map((m) => m.categoryKey);
  expect(new Set(keys).size).toBe(3);
  expect(
    identifyContent(
      "Canal",
      "ESPORTES PPV DISNEY+",
      "https://media.example/user/pass/42.ts",
    ).kind,
  ).toBe("live");
  expect(identifyContent("Nada", "Filmes", undefined).kind).toBe("unknown");
  expect(
    identifyContent(
      "Canal",
      "Sem categoria",
      "https://media.example/user/movie/42.ts",
    ).kind,
  ).toBe("live");
  expect(
    identifyContent("Vídeo", "Sem categoria", "https://media.example/42.mp4")
      .kind,
  ).toBe("unknown");
});
it("Xtream mantém endpoints e IDs de categoria separados mesmo com IDs e nomes conflitantes", async () => {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: any) => {
      const action =
        new URL(String(input)).searchParams.get("action") || "auth";
      calls.push(action);
      const body =
        action === "auth"
          ? { user_info: { auth: 1, allowed_output_formats: ["ts"] } }
          : action.endsWith("_categories")
            ? [
                {
                  category_id: 7,
                  category_name:
                    action === "get_series_categories"
                      ? "CANAIS FILMES E SERIES"
                      : "Novelas",
                },
              ]
            : action === "get_series"
              ? [{ series_id: 42, name: "Série", category_id: 7 }]
              : [
                  {
                    stream_id: 42,
                    name: "Item",
                    category_id: 7,
                    container_extension: "mp4",
                  },
                ];
      return new Response(JSON.stringify(body));
    }),
  );
  const s = { ...source, type: "xtream" as const };
  const rows = await importXtream(s);
  expect(calls).toEqual([
    "auth",
    "get_live_categories",
    "get_live_streams",
    "get_vod_categories",
    "get_vod_streams",
    "get_series_categories",
    "get_series",
  ]);
  expect(new Set(rows.map((m) => m.id)).size).toBe(3);
  expect(new Set(rows.map((m) => m.categoryKey)).size).toBe(3);
  expect(rows.map((m) => m.categoryId)).toEqual(["7", "7", "7"]);
  expect(normalizeMedia(rows[2], s).kind).toBe("series");
  await db.sources.put(s);
  await replaceCatalog(s.id, rows);
  expect((await loadCatalog()).map((m) => m.kind).sort()).toEqual([
    "live",
    "movie",
    "series",
  ]);
});
it("endpoint indisponível falha em vez de substituir o catálogo por uma lista parcial", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: any) => {
      const action = new URL(String(input)).searchParams.get("action");
      if (action === "get_vod_streams")
        return new Response("{}", { status: 503 });
      return new Response(
        JSON.stringify(!action ? { user_info: { auth: 1 } } : []),
      );
    }),
  );
  await expect(importXtream({ ...source, type: "xtream" })).rejects.toThrow();
});
it("reconstrução com IDs corrigidos reúne favoritos e progresso sem duplicar os registros antigos", async () => {
  const s = { ...source };
  const rows = await parseM3U(
    '#EXTM3U\n#EXTINF:-1 group-title="FILMES: DRAMA",Filme\nhttps://media.example/movie/u/p/1.mp4',
    s,
  );
  const current = rows[0];
  await db.sources.put(s);
  await db.media.bulkPut([
    {
      ...current,
      id: "separation:old",
      kind: "series",
      favorite: true,
      position: 123000,
      lastWatched: 100,
      classificationVersion: undefined,
    },
    {
      ...current,
      id: "separation:duplicate-old",
      kind: "movie",
      favorite: false,
      position: 4000,
      lastWatched: 10,
      classificationVersion: undefined,
    },
  ]);
  await replaceCatalog(source.id, rows);
  const loaded = await loadCatalog();
  expect(loaded).toHaveLength(1);
  expect(loaded[0]).toMatchObject({
    id: current.id,
    kind: "movie",
    favorite: true,
    position: 123000,
    lastWatched: 100,
  });
  await replaceCatalog(source.id, rows);
  expect(await loadCatalog()).toHaveLength(1);
  expect((await loadCatalog())[0].position).toBe(123000);
});
it("séries homônimas em categorias diferentes mantêm famílias distintas de episódios", async () => {
  const s = { ...source };
  const rows = await parseM3U(
    '#EXTM3U\n#EXTINF:-1 group-title="SÉRIES: A",História S01E01\nhttps://media.example/series/u/p/1.mkv\n#EXTINF:-1 group-title="SÉRIES: B",História S01E01\nhttps://media.example/series/u/p/2.mkv',
    s,
  );
  const roots = rows.filter((m) => !m.episode),
    episodes = rows.filter((m) => m.episode);
  expect(roots).toHaveLength(2);
  expect(new Set(roots.map((m) => m.seriesId)).size).toBe(2);
  for (const root of roots)
    expect(episodes.filter((m) => m.seriesId === root.seriesId)).toHaveLength(
      1,
    );
});

it("reimportação incorpora capas e metadados no catálogo compacto sem inflar as sobreposições", async () => {
  const s = { ...source };
  const rows = await parseM3U(
    '#EXTM3U\n#EXTINF:-1 group-title="Filmes",Filme\nhttps://media.example/movie/u/p/1.mp4',
    s,
  );
  await db.sources.put(s);
  await db.media.put({
    ...rows[0],
    image: "https://media.example/poster.jpg",
    description: "Sinopse",
    genre: "Drama",
    year: "2021",
    duration: 600000,
    artworkChecked: Date.now(),
    metadataSource: "provider",
  });
  await replaceCatalog(s.id, rows);
  expect(await db.media.count()).toBe(0);
  expect((await loadCatalog())[0]).toMatchObject({
    image: "https://media.example/poster.jpg",
    description: "Sinopse",
    genre: "Drama",
    year: "2021",
    duration: 600000,
  });
});
it("limite de cache não elimina conteúdos válidos do catálogo", async () => {
  const { trimCache } = await import("../src/database/db");
  const s = { ...source };
  const rows = await parseM3U(
    '#EXTM3U\n#EXTINF:-1 group-title="Filmes",Filme\nhttps://media.example/movie/u/p/1.mp4',
    s,
  );
  await db.sources.put(s);
  await replaceCatalog(s.id, rows);
  await trimCache(0);
  expect(await loadCatalog()).toHaveLength(1);
});

it("reimportação preserva metadados e progresso existentes apenas nos blocos compactados", async () => {
  const s = { ...source };
  const text =
    '#EXTM3U\n#EXTINF:-1 group-title="Filmes",Filme\nhttps://media.example/movie/u/p/1.mp4';
  const first = await parseM3U(text, s);
  Object.assign(first[0], {
    image: "https://media.example/cover.jpg",
    description: "Sinopse em cache",
    metadataSource: "provider",
    metadataChecked: Date.now(),
    position: 12345,
    lastWatched: 999,
    favorite: true,
  });
  await db.sources.put(s);
  await replaceCatalog(s.id, first);
  await db.media.clear();
  const fresh = await parseM3U(text, { ...s });
  await replaceCatalog(s.id, fresh);
  expect((await loadCatalog())[0]).toMatchObject({
    image: "https://media.example/cover.jpg",
    description: "Sinopse em cache",
    position: 12345,
    lastWatched: 999,
    favorite: true,
  });
  await db.media.update(fresh[0].id, { favorite: false });
  await replaceCatalog(s.id, await parseM3U(text, { ...s }));
  expect((await loadCatalog())[0].favorite).toBe(false);
});

it("catálogo não transfere capa, favorito ou progresso entre tipos com mesmo nome e endereço", async () => {
  const s = { ...source };
  const url = "https://media.example/shared.m3u8";
  const title = "Mesmo nome";
  const base = { id: "old-movie", sourceId: s.id, externalId: "42", title, url,
    kind: "movie" as const, category: "Teste", added: 0, classificationVersion: CLASSIFICATION_VERSION };
  const movie = { ...base, id: "new-movie" };
  const series = { ...base, id: "new-series", kind: "series" as const };
  const episode = { ...series, id: "new-episode", seriesId: series.id, season: 1, episode: 1 };
  const live = { ...base, id: "new-live", kind: "live" as const };
  await db.sources.put(s);
  await db.media.put({ ...base, image: "https://media.example/movie.jpg", favorite: true,
    position: 1200, artworkChecked: 1 });
  await replaceCatalog(s.id, [live, series, episode, movie]);
  const result = new Map((await loadCatalog()).map((row) => [row.id, row]));
  expect(result.get(movie.id)).toMatchObject({
    image: "https://media.example/movie.jpg", favorite: true, position: 1200,
  });
  for (const { id } of [live, series, episode]) {
    expect(result.get(id)?.image).toBeUndefined();
    expect(result.get(id)?.favorite).toBeUndefined();
    expect(result.get(id)?.position).toBeUndefined();
  }
});

it("catálogo rejeita dois registros com a mesma chave em vez de sobrescrever", async () => {
  const item = { id: "duplicate", sourceId: source.id, externalId: "1", title: "Título",
    kind: "movie" as const, category: "Filmes", added: 1 };
  await replaceCatalog(source.id, [item]);
  await expect(replaceCatalog(source.id, [item, { ...item, kind: "live" }])).rejects.toThrow("duplicado");
  expect(await loadCatalog()).toEqual([expect.objectContaining({ id: item.id, kind: "movie" })]);
});
