import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { db } from "../src/database/db";
import { parseXMLTVStream, xmltvTime } from "../src/epg/xmltv";
import { importEpg } from "../src/epg/refresh";
import {
  invalidateEpg,
  programmeWindow,
  epgRepositoryStats,
} from "../src/epg/repository";
import type { Source, Media } from "../src/models";
const source = {
  id: "epg-test",
  name: "Teste",
  type: "m3u",
  url: "https://example.test/list",
  enabled: true,
  allowHttp: false,
  interval: 24,
} as Source;
const media = {
  id: "m",
  sourceId: source.id,
  title: "Canal",
  tvgId: "a",
  kind: "live",
  category: "Teste",
  added: 0,
} as Media;
const programme =
  '<programme channel="a" start="20261106090000 -0300" stop="20261106100000 -0300"><title>Notícias</title><desc>Descrição real</desc></programme>';
beforeEach(async () => {
  for (const t of [
    db.epg,
    db.epgChunks,
    db.epgChannels,
    db.epgState,
    db.sources,
  ])
    await t.clear();
  invalidateEpg();
});
it("lê fragmentos pequenos, canal vazio e declaração depois dos programas", async () => {
  const xml =
    "<tv>" +
    programme +
    '<channel id="a"><display-name>Canal</display-name></channel><channel id="b"/></tv>';
  const rows: any[] = [];
  const result = await parseXMLTVStream(
    (async function* () {
      for (let i = 0; i < xml.length; i += 7) yield xml.slice(i, i + 7);
    })(),
    source.id,
    async (b) => {
      rows.push(...b);
    },
  );
  expect(result.names.get("a")).toEqual(["Canal"]);
  expect(result.names.has("b")).toBe(true);
  expect(rows[0].title).toBe("Notícias");
  expect(rows[0].start).toBe(Date.UTC(2026, 10, 6, 12));
  expect(xmltvTime("20260230090000")).toBeNaN();
});
it("preserva geração ativa se XML termina incompleto", async () => {
  await importEpg(
    source,
    new Response('<tv><channel id="a"/>' + programme + "</tv>"),
  );
  const state = await db.epgState.get(source.id);
  await expect(
    importEpg(source, new Response("<tv>" + programme.repeat(300))),
  ).rejects.toThrow();
  expect(await db.epgState.get(source.id)).toEqual(state);
  expect(
    (
      await programmeWindow(
        media,
        Date.UTC(2026, 10, 6, 12),
        Date.UTC(2026, 10, 6, 13),
      )
    )[0].title,
  ).toBe("Notícias");
  expect(
    await db.epgChunks.where("generation").notEqual(state!.generation).count(),
  ).toBe(0);
});
it("consulta cache por janela e rejeita nomes ambíguos", async () => {
  const xml =
    '<tv><channel id="a"><display-name>Canal</display-name></channel><channel id="b"><display-name>Canal</display-name></channel>' +
    programme +
    "</tv>";
  await importEpg(source, new Response(xml));
  const start = Date.UTC(2026, 10, 6, 12),
    end = start + 3600000;
  expect(
    await programmeWindow({ ...media, tvgId: undefined }, start, end),
  ).toEqual([]);
  const a = await programmeWindow(media, start, end),
    before = epgRepositoryStats();
  expect(await programmeWindow(media, start, end)).toEqual(a);
  expect(epgRepositoryStats().hits).toBe(before.hits + 1);
  expect(a).toHaveLength(1);
});
it("emite lotes limitados em listas grandes", async () => {
  let max = 0,
    count = 0;
  await parseXMLTVStream(
    (async function* () {
      yield '<tv><channel id="a"/>';
      for (let i = 0; i < 30; i++) yield programme.repeat(100);
      yield "</tv>";
    })(),
    source.id,
    async (rows) => {
      max = Math.max(max, rows.length);
      count += rows.length;
    },
  );
  expect(max).toBeLessThanOrEqual(256);
  expect(count).toBe(3000);
});

it("alteração parcial do player preserva aparência e estilo de legenda", async () => {
  const { useStore } = await import("../src/app/store");
  const { defaults } = await import("../src/models");
  useStore.setState({
    settings: {
      ...defaults,
      accent: "#34d399",
      subtitles: { ...defaults.subtitles, size: 36 },
    },
  });
  await useStore.getState().configure({ player: "html5" });
  expect(useStore.getState().settings.accent).toBe("#34d399");
  expect(useStore.getState().settings.subtitles.size).toBe(36);
  expect((await db.settings.get("main"))?.value.player).toBe("html5");
});
