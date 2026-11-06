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
