import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { PairingBroker } from "../manager/src/pairing";
import { parseM3U } from "../src/providers/M3UProvider";
import { db, replaceCatalog, loadCatalog } from "../src/database/db";
import { normalizeTracks } from "../src/player/tracks";
import type { Source } from "../src/models";
const source: Source = {
  id: "preserve",
  name: "Teste",
  type: "m3u",
  kind: "live",
  url: "https://media.example/list",
  enabled: true,
  allowHttp: false,
  interval: 0,
};
test("canais homônimos e EPG compartilhado preservam links e categorias distintos", async () => {
  const rows = await parseM3U(
    "#EXTM3U\n" +
      [
        "https://media.example/live/one/secret/1.ts",
        "https://media.example/live/one/secret/2.ts",
        "https://media.example/live/one/secret/3.m3u8",
      ]
        .map(
          (url) =>
            `#EXTINF:-1 tvg-id="sports" group-title="Esportes",Esporte HD\n${url}`,
        )
        .join("\n"),
    source,
  );
  expect(rows).toHaveLength(3);
  expect(new Set(rows.map((m) => m.id)).size).toBe(3);
  expect(rows.every((m) => m.tvgId === "sports")).toBe(true);
});
test("migração do identificador de canal preserva favorito e histórico pelo link exato", async () => {
  await Promise.all([db.sources.clear(), db.media.clear(), db.catalog.clear()]);
  await db.sources.put(source);
  const url = "https://media.example/live/user/pass/1.ts";
  await db.media.put({
    id: "preserve:old",
    sourceId: source.id,
    externalId: "old",
    title: "Esporte",
    kind: "live",
    category: "Esportes",
    url,
    added: 10,
    favorite: true,
    lastWatched: 100,
  });
  const rows = await parseM3U(
    `#EXTM3U\n#EXTINF:-1 tvg-id="sports" group-title="Esportes",Esporte\n${url}`,
    source,
  );
  await replaceCatalog(source.id, rows);
  const actual = await loadCatalog();
  expect(actual).toHaveLength(1);
  expect(actual[0]).toMatchObject({ favorite: true, lastWatched: 100 });
});
test("QR temporário exige confirmação da TV, expira e não contém Device Key", () => {
  let now = 1000;
  const broker = new PairingBroker(() => now);
  const pair = broker.create("device");
  expect(pair).not.toHaveProperty("key");
  const claim = broker.claim(pair.token);
  expect(broker.status(pair.token, claim.claim)).not.toHaveProperty("session");
  expect(() => broker.decide("other", pair.token, true)).toThrow();
  broker.decide("device", pair.token, true);
  const granted = broker.status(pair.token, claim.claim);
  expect(broker.authorized("device", "Bearer " + granted.session)).toBe(true);
  expect(broker.authorized("other", "Bearer " + granted.session)).toBe(false);
  expect(() => broker.claim(pair.token)).toThrow();
  now += 120001;
  expect(() => broker.status(pair.token, claim.claim)).toThrow();
  now += 2 * 3600000;
  expect(broker.authorized("device", "Bearer " + granted.session)).toBe(false);
});
test("idioma não identificado é explícito e idiomas por nome são metadados válidos", () => {
  const rows = normalizeTracks([
    { type: "sound", index: 1, extra_info: '{"LANGUAGE_CODE":"eng"}' },
    { type: "TEXT", index: 2, label: "Portuguese (Brazil)" },
    { type: "AUDIO", index: 3, extra_info: '{"language":"und"}' },
  ]);
  expect(rows.map((t) => t.label)).toEqual([
    "Inglês",
    "Português (Brasil)",
    "Idioma não identificado · áudio 4",
  ]);
});

test("vírgulas em atributos M3U entre aspas simples preservam título e categoria", async () => {
  const rows = await parseM3U(
    "#EXTM3U\n#EXTINF:-1 tvg-id='news' group-title='Notícias, Brasil',Canal Jornal\nhttps://media.example/live/news.ts",
    source,
  );
  expect(rows[0]).toMatchObject({
    title: "Canal Jornal",
    category: "Notícias, Brasil",
  });
});
test("AVPlay complementa idioma vazio com metadados reais da faixa ativa", async () => {
  const { SamsungAvPlayAdapter } =
    await import("../src/player/SamsungAvPlayAdapter");
  const api = {
    getTotalTrackInfo: () => [
      { type: "AUDIO", index: 0, extra_info: '{"language":"und","fourCC":"AACL"}' },
    ],
    getCurrentStreamInfo: () => [
      { type: "AUDIO", index: 0, extra_info: '{"language":"eng"}' },
    ],
  };
  vi.stubGlobal("window", { webapis: { avplay: api } });
  try {
    const adapter = new SamsungAvPlayAdapter({
      initialBuffer: 0,
      resumeBuffer: 0,
      live: false,
      onStatus() {},
      onError() {},
      onEnd() {},
    });
    expect(normalizeTracks(adapter.tracks())[0]).toMatchObject({
      language: "en",
      label: "Inglês",
      active: true,
      codec: "AACL",
    });
    api.getCurrentStreamInfo = () => {
      throw Error("not ready");
    };
    expect(adapter.tracks()).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
