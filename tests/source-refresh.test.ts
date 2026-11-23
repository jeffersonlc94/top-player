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
  expect(request).not.toHaveBeenCalled();
  await useStore.getState().updateEpg(source);
  expect(useStore.getState().items[0]?.title).toBe("Canal sintético");
  expect(await db.epg.get("old")).toBeDefined();
  expect(useStore.getState().message).toContain(
    "programação anterior preservados",
  );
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

it("atualização grande mantém o catálogo publicado quando a fonte falha", async () => {
  const { replaceCatalog } = await import("../src/database/db");
  const source: Source = {
    id: "bounded",
    name: "Teste grande",
    type: "m3u",
    url: "https://media.example/list",
    kind: "live",
    enabled: true,
    allowHttp: false,
    interval: 0,
  };
  const items = Array.from({ length: 30001 }, (_, i) => ({
    id: "bounded:" + i,
    sourceId: source.id,
    externalId: String(i),
    title: "Item " + i,
    kind: "movie" as const,
    category: "Teste",
    added: 0,
  }));
  await db.sources.put(source);
  await replaceCatalog(source.id, items);
  useStore.setState({
    items,
    sources: [source],
    busy: false,
    catalogLoading: false,
    settings: defaults,
  });
  vi.mocked(importSource).mockImplementationOnce(async () => {
    expect(useStore.getState().items).toBe(items);
    expect(useStore.getState().busy).toBe(true);
    throw Error("network");
  });
  await useStore.getState().refresh(source);
  expect(
    useStore.getState().items.filter((m) => m.sourceId === source.id),
  ).toHaveLength(30001);
  expect(useStore.getState().busy).toBe(false);
  expect(useStore.getState().catalogUpdating).toBe(false);
});

it("atualização reaproveita os registros salvos sem reiniciar nem descomprimir o catálogo novamente", async () => {
  const source: Source = {
    id: "restart", name: "Lista para atualizar", type: "m3u",
    url: "https://media.example/list", enabled: true, kind: "movie",
    allowHttp: false, interval: 0,
  };
  const old = { id: "restart:one", sourceId: source.id, externalId: "one",
    title: "Anterior", kind: "movie" as const, category: "Filmes", added: 0 };
  await db.sources.put(source);
  const { replaceCatalog, loadCatalog } = await import("../src/database/db");
  await replaceCatalog(source.id, [{ ...old }]);
  await db.media.put({ ...old, favorite: true, position: 42000 });
  useStore.setState({ items: [old], sources: [source], busy: false,
    catalogLoading: false, catalogUpdating: false });
  vi.mocked(importSource).mockImplementationOnce(async () => {
    expect(useStore.getState().catalogUpdating).toBe(true);
    return [{ ...old, title: "Atualizado" }];
  });
  const diskReads = vi.spyOn(db.catalog, "bulkGet");
  try {
    await useStore.getState().refresh(source);
    expect(diskReads).not.toHaveBeenCalled();
    expect(useStore.getState().catalogUpdating).toBe(false);
    expect(useStore.getState().busy).toBe(false);
    expect(useStore.getState().items[0].title).toBe("Atualizado");
    const persisted = await loadCatalog(undefined, source.id);
    expect(persisted[0].title).toBe("Atualizado");
    expect(useStore.getState().items).toEqual(persisted);
    expect(useStore.getState().items[0]).toMatchObject({ favorite: true, position: 42000 });
    expect((await db.sources.get(source.id))?.updated).toBeGreaterThan(0);
  } finally {
    diskReads.mockRestore();
    useStore.setState({ catalogUpdating: false });
  }
});

it("cancelamento libera a tela sem reiniciar ou trocar o catálogo", async () => {
  const source: Source = { id: "cancel-update", name: "Cancelar", type: "m3u",
    url: "https://media.example/list", enabled: true, kind: "movie", allowHttp: false, interval: 0 };
  const item = { id: "cancel-update:one", sourceId: source.id, externalId: "one",
    title: "Preservado", kind: "movie" as const, category: "Filmes", added: 0 };
  useStore.setState({ items: [item], sources: [source], busy: false,
    catalogLoading: false, catalogUpdating: false });
  vi.mocked(importSource).mockImplementationOnce(async (_source, options) => {
    expect(useStore.getState().catalogUpdating).toBe(true);
    useStore.getState().cancelImport();
    options?.signal?.throwIfAborted();
    return [];
  });
  await useStore.getState().refresh(source);
  expect(useStore.getState().catalogUpdating).toBe(false);
  expect(useStore.getState().items).toEqual([item]);
  expect(useStore.getState().message).toContain("cancelada");
});

it("falha na gravação grande libera a importação e recupera os registros anteriores", async () => {
  const { replaceCatalog } = await import("../src/database/db");
  const source: Source = {
    id: "writefail",
    name: "Teste de gravação",
    type: "m3u",
    url: "https://media.example/list",
    kind: "live",
    enabled: true,
    allowHttp: false,
    interval: 0,
  };
  const old = Array.from({ length: 30001 }, (_, i) => ({
    id: "writefail:" + i,
    sourceId: source.id,
    externalId: String(i),
    title: "Anterior " + i,
    kind: "movie" as const,
    category: "Teste",
    added: 0,
  }));
  await db.sources.put(source);
  await replaceCatalog(source.id, old);
  const incoming = old.map((m) => ({ ...m, title: "Novo " + m.externalId }));
  useStore.setState({
    items: old,
    sources: [source],
    busy: false,
    catalogLoading: false,
    settings: defaults,
  });
  vi.mocked(importSource).mockResolvedValueOnce(incoming);
  const write = vi
    .spyOn(db.catalog, "bulkPut")
    .mockRejectedValueOnce(Error("QuotaExceededError"));
  try {
    await useStore.getState().refresh(source);
  } finally {
    write.mockRestore();
  }
  expect(incoming).toHaveLength(0);
  expect(
    useStore.getState().items.filter((m) => m.sourceId === source.id),
  ).toHaveLength(30001);
  expect(
    useStore.getState().items.find((m) => m.id === "writefail:42")?.title,
  ).toBe("Anterior 42");
  expect(useStore.getState().message).toContain("Armazenamento insuficiente");
  expect(useStore.getState().busy).toBe(false);
});

it("altera favorito e progresso durante a gravação sem perder as mudanças", async () => {
  const { replaceCatalog, loadCatalog } = await import("../src/database/db");
  const old = {
    id: "concurrent:42",
    sourceId: "concurrent",
    externalId: "42",
    title: "Filme",
    kind: "movie" as const,
    category: "Teste",
    added: 1,
    favorite: true,
    position: 1,
  };
  await replaceCatalog(old.sourceId, [{ ...old }]);
  let update: Promise<unknown> | undefined;
  await replaceCatalog(old.sourceId, [{ ...old }], (done, total) => {
    if (done === total)
      update = db.media.update(old.id, { favorite: false, position: 4321 });
  });
  await update;
  expect((await loadCatalog(undefined, old.sourceId))[0]).toMatchObject({
    favorite: false,
    position: 4321,
  });
});
