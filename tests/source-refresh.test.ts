import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
import { db } from "../src/database/db";
import { useStore } from "../src/app/store";
import { defaults, type Source } from "../src/models";
import { importSource } from "../src/providers";
import { request } from "../src/security/urls";
vi.mock("../src/providers", () => ({ importSource: vi.fn() }));
vi.mock("../src/security/urls", () => ({
  validUrl: (raw: string) => new URL(raw),
  request: vi.fn(),
}));
it("preserva catálogo e EPG anterior se a atualização XMLTV falhar", async () => {
  await db.media.clear();
  await db.catalog.clear();
  await db.sources.clear();
  await db.epg.clear();
  await db.settings.clear();
  const source: Source = {
    id: "s",
    name: "Sintética",
    type: "m3u",
    url: "https://media.example/list",
    epg: "https://media.example/epg",
    kind: "live",
    enabled: true,
    allowHttp: false,
    interval: 24,
  };
  const item = {
    id: "s:one",
    sourceId: "s",
    externalId: "one",
    title: "Canal sintético",
    kind: "live" as const,
    category: "Teste",
    added: Date.now(),
  };
  await db.sources.put(source);
  await db.epg.put({
    id: "old",
    sourceId: "s",
    channel: "one",
    title: "Programação anterior",
    start: Date.now(),
    end: Date.now() + 3600000,
  });
  vi.mocked(importSource).mockResolvedValue([item]);
  vi.mocked(request).mockRejectedValue(Error("EPG indisponível"));
  useStore.setState({
    items: [],
    sources: [],
    epg: [],
    settings: defaults,
    busy: false,
  });
  await useStore.getState().refresh(source);
  expect(useStore.getState().items[0]?.title).toBe("Canal sintético");
  expect(await db.epg.get("old")).toBeDefined();
  expect(useStore.getState().message).toContain("EPG indisponível");
  expect(useStore.getState().busy).toBe(false);
  expect((await db.sources.get("s"))?.updated).toBeGreaterThan(0);
});
it("atualiza somente EPG sem baixar novamente o catálogo", async () => {
  const source = await db.sources.get("s");
  expect(source).toBeDefined();
  const existingItems = useStore.getState().items;
  vi.mocked(importSource).mockClear();
  const stamp = (date: Date) =>
    date.toISOString().replace(/[-:T]/g, "").slice(0, 14) + " +0000";
  const xml = `<!DOCTYPE tv SYSTEM "xmltv.dtd"><tv><programme channel="one" start="${stamp(new Date())}" stop="${stamp(new Date(Date.now() + 3600000))}"><title>Guia atualizado</title></programme></tv>`;
  vi.mocked(request).mockResolvedValue(new Response(xml));
  await useStore.getState().updateEpg(source!);
  expect(importSource).not.toHaveBeenCalled();
  expect(useStore.getState().items).toBe(existingItems);
  expect(useStore.getState().epg[0]?.title).toBe("Guia atualizado");
  expect(useStore.getState().message).toContain("1 programas");
});
