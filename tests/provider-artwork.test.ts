import { afterEach, expect, test, vi } from "vitest";
import { completeCatalogArtwork } from "../src/services/catalogArtwork";
import type { Media, Source } from "../src/models";
import {
  catalogPoster,
  indexProviderCatalogue,
  providerArtworkId,
  sourceMetadata,
} from "../src/services/metadata";

const source: Source = {
  id: "covers",
  name: "Covers",
  type: "xtream",
  url: "https://provider.example/iptv",
  enabled: true,
  kind: "live",
  allowHttp: false,
  interval: 0,
};
const generic = "https://images.example/placeholder.jpg";
const good = "https://images.example/correct.jpg";
const item = (
  kind: "movie" | "series",
  overrides: Partial<Media> = {},
): Media => ({
  id: kind,
  sourceId: source.id,
  externalId: "42",
  title: "Fúria (2026)",
  kind,
  category: "Teste",
  added: 0,
  ...overrides,
});

afterEach(() => vi.unstubAllGlobals());

test("protege a capa existente, ignora o genérico e prefere o ID Xtream", () => {
  const catalogue = indexProviderCatalogue(
    [
      { stream_id: 42, name: "Renamed", cover: generic, stream_icon: good },
      {
        stream_id: 49,
        name: "Fúria (2026)",
        cover: "https://images.example/other.jpg",
      },
      ...["Alfa", "Beta", "Gama"].map((name, i) => ({
        stream_id: i,
        name,
        cover: generic,
      })),
    ],
    source,
    "movie",
  );
  expect(
    catalogPoster(
      catalogue,
      source,
      item("movie", { image: generic }),
      new Set(),
    ),
  ).toBe(good);
  expect(
    catalogPoster(
      catalogue,
      source,
      item("movie", { image: "https://images.example/original.jpg" }),
      new Set(),
    ),
  ).toBeUndefined();
});

test("usa nome e ano quando falta ID confiável e recusa títulos ambíguos", () => {
  const playlist = { ...source, type: "m3u" as const };
  const catalogue = indexProviderCatalogue(
    [
      { series_id: 42, name: "Fúria", year: "2025", cover: generic },
      { series_id: 43, name: "Furia", year: "2026", cover: "/covers/2026.jpg" },
    ],
    playlist,
    "series",
  );
  expect(catalogPoster(catalogue, playlist, item("series"), new Set())).toBe(
    "https://provider.example/covers/2026.jpg",
  );
  expect(
    catalogPoster(
      catalogue,
      playlist,
      item("series", { title: "Fúria" }),
      new Set(),
    ),
  ).toBeUndefined();
  expect(
    providerArtworkId(
      playlist,
      item("series", {
        title: "1883",
        externalId: "1883",
        classification: "xtream-endpoint",
      }),
    ),
  ).toBeUndefined();
  expect(
    providerArtworkId(
      playlist,
      item("series", { classificationMeta: { "series-id": "43" } }),
    ),
  ).toBe("43");
  expect(
    providerArtworkId(
      playlist,
      item("movie", { url: "https://provider.example/iptv/movie/u/p/42.mp4" }),
    ),
  ).toBe("42");
});

test.each(["movie", "series"] as const)(
  "recupera %s pelos detalhes ou pelo catálogo e descarta genéricos",
  async (kind) => {
    const key = kind === "movie" ? "stream_id" : "series_id";
    const detailKey = kind === "movie" ? "vod_id" : "series_id";
    const rows = [
      { [key]: 42, name: "Fúria (2026)", cover: good },
      { [key]: 43, name: "Detalhes", cover: generic },
      ...["Alfa", "Beta", "Gama"].map((name, i) => ({
        [key]: i,
        name,
        cover: generic,
      })),
    ];
    const fetcher = vi.fn(async (value: string) => {
      const params = new URL(value).searchParams;
      const id = params.get(detailKey);
      if (!id) return Response.json(rows);
      if (id === "43")
        return Response.json({
          info: {
            movie_image: generic,
            stream_icon: "//images.example/detail.jpg",
          },
        });
      return Response.json({
        info: {
          cover: generic,
          movie_image: "https://images.example/zumba.jpg",
        },
      });
    });
    vi.stubGlobal("fetch", fetcher);
    expect((await sourceMetadata(source, item(kind))).image).toBe(good);
    expect(
      (
        await sourceMetadata(
          source,
          item(kind, { title: "Detalhes", externalId: "43" }),
        )
      ).image,
    ).toBe("https://images.example/detail.jpg");
    fetcher.mockImplementationOnce(
      async () => new Response(null, { status: 503 }),
    );
    expect((await sourceMetadata(source, item(kind))).image).toBe(good);
    expect(fetcher).toHaveBeenCalledTimes(4);
  },
);

test("importação corrige URLs pelo catálogo sem baixar imagens nem detalhes", async () => {
  const playlist = {
    ...source,
    id: "import-artwork",
    type: "m3u" as const,
    url: "https://provider.example/get.php?username=test&password=test",
  };
  const valid = "https://images.example/original.jpg";
  const rows = [
    item("movie", {
      externalId: "1",
      title: "Filme renomeado",
      url: "https://provider.example/movie/u/p/42.mp4",
    }),
    item("series", {
      id: "serie",
      externalId: "sem-id",
      image: "https://images.example/zumba.jpg",
    }),
    item("series", { id: "original", title: "Outro título", image: valid }),
  ];
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const request = new URL(url);
      expect(request.pathname).toBe("/player_api.php");
      const action = request.searchParams.get("action")!;
      requests.push(action);
      return Response.json(
        action === "get_series"
          ? [{ series_id: 47, name: "Fúria (2026)", cover: good }]
          : [{ stream_id: 42, name: "Nome original", stream_icon: good }],
      );
    }),
  );
  await completeCatalogArtwork(
    playlist,
    rows,
    new AbortController().signal,
    () => {},
  );
  expect(rows.map(({ image }) => image)).toEqual([good, good, valid]);
  expect(rows.map(({ providerId }) => providerId)).toEqual([
    "42",
    "47",
    undefined,
  ]);
  expect(requests).toEqual(["get_vod_streams", "get_series"]);
});

test("atualização manual recupera capa do catálogo mesmo com ID já salvo", async () => {
  const saved = { ...source, id: "manual-artwork", catalogRevision: 1 };
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (value: string) => {
      const action = new URL(value).searchParams.get("action")!;
      requests.push(action);
      return Response.json(
        action === "get_series"
          ? [{ series_id: 42, name: "Fúria (2026)", cover: good }]
          : { info: { cover: "https://images.example/zumba.jpg" } },
      );
    }),
  );
  const changes = await sourceMetadata(
    saved,
    item("series"),
    undefined,
    undefined,
    true,
  );
  expect(changes.image).toBe(good);
  expect(requests).toEqual(["get_series_info", "get_series"]);
});

test("o título completo distingue as duas séries Fúria de 2026 do mesmo provedor", async () => {
  const playlist = {
    ...source,
    type: "m3u" as const,
    id: "furia-real-case",
    url: "https://provider.example/get.php?username=demo&password=demo",
  };
  const rows = [
    {
      series_id: 5849,
      name: "Fúria",
      releaseDate: "2026-07-27",
      cover: generic,
    },
    {
      series_id: 5924,
      name: "Fúria (2026)",
      releaseDate: "2026-07-29",
      cover: good,
    },
  ];
  const title = item("series", {
    externalId: "Fúria (2026)",
    title: "Fúria (2026)",
  });
  const ids: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (value: string) => {
      const id = new URL(value).searchParams.get("series_id");
      if (!id) return Response.json(rows);
      ids.push(id);
      if (id === "5849") return Response.json({
        info: { name: "Fúria", cover: generic, plot: "Outro título da lista" },
      });
      return Response.json({
        info: {
          name: "Fúria (2026)",
          cover: good,
          plot: "Série brasileira de MMA",
        },
      });
    }),
  );
  expect(await sourceMetadata(playlist, title)).toMatchObject({
    providerId: "5924",
    image: good,
    description: "Série brasileira de MMA",
  });
  const shortTitle = item("series", { title: "Fúria", externalId: "Fúria" });
  expect(await sourceMetadata(playlist, shortTitle)).toMatchObject({
    providerId: "5849", image: generic, description: "Outro título da lista",
  });
  expect(ids).toEqual(["5924", "5849"]);
  const ambiguous = indexProviderCatalogue(
    [...rows, { ...rows[1], series_id: 9999 }],
    playlist,
    "series",
  );
  expect(ambiguous.match(title)).toBeUndefined();
  const shortAmbiguous = indexProviderCatalogue(
    [...rows, { ...rows[0], series_id: 9999 }], playlist, "series",
  );
  expect(shortAmbiguous.match(shortTitle)).toBeUndefined();
});

test("metadados de filme e série com o mesmo título e ID ficam em endpoints distintos", async () => {
  const vod = { ...source, id: "vod-homonym", catalogRevision: 1 };
  const requested: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (value: string) => {
      const query = new URL(value).searchParams;
      const action = query.get("action")!;
      requested.push(
        action + ":" + (query.get("vod_id") || query.get("series_id")),
      );
      return Response.json({
        info: {
          cover:
            action === "get_vod_info"
              ? good
              : "https://images.example/series.jpg",
        },
      });
    }),
  );
  expect((await sourceMetadata(vod, item("movie"))).image).toBe(good);
  expect((await sourceMetadata(vod, item("series"))).image).toBe(
    "https://images.example/series.jpg",
  );
  expect(
    await sourceMetadata(vod, { ...item("series"), kind: "live" }),
  ).toEqual({});
  expect(requested).toEqual(["get_vod_info:42", "get_series_info:42"]);
});

test("ID conhecido não cai em homônimo com outro ID", () => {
  const catalog = indexProviderCatalogue(
    [{ stream_id: 17, name: "Fúria (2026)", cover: good }],
    source,
    "movie",
  );
  expect(catalog.match(item("movie"), "42")).toBeUndefined();
  expect(catalog.match(item("series"), "17")).toBeUndefined();
  expect(catalog.match(item("movie"))?.id).toBe("17");
});
