import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { importXtream, xtreamStreamUrl } from "../src/providers/XtreamProvider";
import { shortEpg } from "../src/epg/short";
import { normalizeTracks } from "../src/player/tracks";
import { db } from "../src/database/db";
import type { Source } from "../src/models";
const source: Source = {
  id: "protocol-test",
  name: "Teste",
  type: "xtream",
  url: "https://media.example",
  username: "synthetic",
  password: "synthetic",
  kind: "live",
  enabled: true,
  allowHttp: false,
  interval: 0,
};
test("Xtream publica categorias primeiro, resolve links de protocolo e mantém identificador XMLTV", async () => {
  const calls: string[] = [],
    hints: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: any) => {
      const action =
        new URL(String(input)).searchParams.get("action") || "auth";
      calls.push(action);
      if (action === "get_live_streams") expect(hints).toContain("Notícias");
      const body =
        action === "auth"
          ? { user_info: { auth: 1, allowed_output_formats: ["ts"] } }
          : action === "get_live_categories"
            ? [{ category_id: 7, category_name: "Notícias" }]
            : action === "get_live_streams"
              ? [
                  {
                    stream_id: 42,
                    name: "Canal",
                    category_id: 7,
                    epg_channel_id: "canal.id",
                  },
                ]
              : action === "get_vod_streams"
                ? [{ stream_id: 55, name: "Filme", container_extension: "mp4" }]
                : [];
      return new Response(JSON.stringify(body));
    }),
  );
  try {
    const rows = await importXtream(source, {
      onCategories: (_, names) => hints.push(...names),
    });
    expect(calls.indexOf("get_live_categories")).toBeLessThan(
      calls.indexOf("get_live_streams"),
    );
    expect(rows[0]).toMatchObject({
      tvgId: "canal.id",
      url: "https://media.example/live/synthetic/synthetic/42.ts",
    });
    expect(rows.find((m) => m.kind === "movie")?.url).toBe(
      "https://media.example/movie/synthetic/synthetic/55.mp4",
    );
    expect(xtreamStreamUrl(source, "movie", "55", undefined)).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});
test("EPG curto deduplica pedidos, decodifica UTF-8 e grava na fonte correta", async () => {
  await db.epg.clear();
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          epg_listings: [
            {
              title: Buffer.from("Notícias").toString("base64"),
              start_timestamp: "1793970000",
              stop_timestamp: "1793973600",
            },
          ],
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    const item = {
      id: "epg-item",
      sourceId: source.id,
      externalId: "72",
      title: "Canal teste",
      kind: "live" as const,
      category: "Teste",
      tvgId: "tv.id",
      added: 0,
    };
    const [a, b] = await Promise.all([
      shortEpg(source, item),
      shortEpg(source, item),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(a[0]).toMatchObject({
      title: "Notícias",
      sourceId: source.id,
      channel: "tv.id",
    });
    expect(await db.epg.count()).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
test("idiomas em pares chave/valor são reconhecidos sem inferir região ausente", () => {
  expect(
    normalizeTracks([
      { type: "AUDIO", index: 1, extra_info: "Language=por;channels=2" },
      { type: "TEXT", index: 2, extra_info: "Track_Lang=pt-BR" },
    ]).map((t) => t.label),
  ).toEqual(["Português", "Português (Brasil)"]);
});
