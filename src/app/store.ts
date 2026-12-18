import { importEpg } from "../epg/refresh";
import { recordDiagnostic } from "../performance/sessionLog";
import { create } from "zustand";
import { db, replaceCatalog, loadCatalog, loadEpisodes, rechunkCatalog, seriesKeysFor, isEpisodeChunk, foldArtworkOverlays } from "../database/db";
import {
  defaults,
  subtitleDefaults,
  type Media,
  type Source,
  type Settings,
  type Programme,
} from "../models";
import { CLASSIFICATION_VERSION } from "../models/catalog";
import { itemById, replaceItem } from "./itemIndex";
import { contentCounts } from "../providers/diagnostics";
import { importSource } from "../providers";
import { completeCatalogArtwork } from "../services/catalogArtwork";
import { yieldToUI } from "../performance/tasks";
interface State {
  categoryHints: { sourceId: string; kind: Media["kind"]; name: string }[];
  items: Media[];
  sources: Source[];
  epg: Programme[];
  settings: Settings;
  settingsReady: boolean;
  managerStatus: string;
  vpnProfile: {
    name: string;
    addresses: string[];
    peers: { endpoint?: string }[];
  } | null;
  cancelImport: () => void;
  catalogLoading: boolean;
  catalogUpdating: boolean;
  catalogStage: string;
  catalogProgress?: number;
  firstImport: boolean;
  failedImport?: Source;
  saveProgress: (
    m: Media,
    p: Partial<Media>,
    publish?: boolean,
  ) => Promise<void>;
  busy: boolean;
  message: string;
  load: () => Promise<void>;
  refresh: (s: Source, automatic?: boolean) => Promise<void>;
  pauseBackgroundImport: () => void;
  patch: (m: Media, p: Partial<Media>) => Promise<void>;
  enrich: (
    changes: { item: Media; changes: Partial<Media>; artworkOnly?: boolean }[],
  ) => Promise<void>;
  configure: (s: Partial<Settings>) => Promise<void>;
  updateEpg: (s: Source) => Promise<void>;
  /** Garante na memória os episódios da série (ou da série do episódio) informada. */
  ensureEpisodes: (m: Media) => Promise<void>;
}
/** Manutenção em segundo plano depois da abertura: formato dos blocos e registros de capa. */
async function maintainCatalog(items: Media[]) {
  await migrateCatalogLayout(items);
  const state = useStore.getState();
  if (state.busy || state.catalogLoading) return;
  try {
    const count = await foldArtworkOverlays();
    if (count) recordDiagnostic("catalog-artwork-folded", { count });
  } catch {
    recordDiagnostic("catalog-layout-failed");
  }
}
// Séries cujos episódios já estão na memória, e cargas em andamento.
const loadedSeries = new Set<string>();
const pendingSeries = new Map<string, Promise<void>>();
function markLoaded(items: Media[]) {
  for (const item of items)
    if (item.kind === "series" && item.episode) for (const key of seriesKeysFor(item)) loadedSeries.add(key);
}
/**
 * Catálogos gravados antes da 1.11 guardam episódios junto com os títulos e por isso
 * eles sobem inteiros na abertura. Regrava cada fonte uma vez, em segundo plano,
 * usando os itens que acabaram de ser carregados.
 */
async function migrateCatalogLayout(items: Media[]) {
  const keys = (await db.catalog.toCollection().primaryKeys()) as string[];
  const legacy = new Set<string>();
  const withEpisodeChunks = new Set<string>();
  for (const key of keys) {
    const sourceId = key.slice(0, key.lastIndexOf(":"));
    (isEpisodeChunk(key) ? withEpisodeChunks : legacy).add(sourceId);
  }
  for (const sourceId of legacy) {
    if (withEpisodeChunks.has(sourceId)) continue;
    const rows = items.filter((item) => item.sourceId === sourceId);
    // Sem episódios na memória não há o que separar (e regravar apagaria dados).
    if (!rows.some((item) => item.kind === "series" && item.episode)) continue;
    const state = useStore.getState();
    if (state.busy || state.catalogLoading) return;
    try {
      await rechunkCatalog(sourceId, rows);
      recordDiagnostic("catalog-layout-migrated", { count: rows.length });
    } catch {
      recordDiagnostic("catalog-layout-failed");
    }
  }
}
let importController: AbortController | undefined;
let automaticImport = false;
let settingsWrites: Promise<unknown> = Promise.resolve();
const writes = new Map<string, Promise<Media>>();
function persistMedia(m: Media, p: Partial<Media>) {
  const task = (writes.get(m.id) || Promise.resolve())
    .catch(() => {})
    .then(() => db.transaction("rw", db.media, async () => {
      const previous = await db.media.get(m.id);
      const original = m.tmdb
        ? itemById(useStore.getState().items, m.id) || m
        : m;
      const next = { ...original, ...previous, ...p };
      await db.media.put(next);
      return next;
    }));
  writes.set(m.id, task);
  void task
    .finally(() => {
      if (writes.get(m.id) === task) writes.delete(m.id);
    })
    .catch(() => {});
  return task;
}
export const useStore = create<State>((set, get) => ({
  categoryHints: [],
  items: [],
  sources: [],
  epg: [],
  settings: defaults,
  settingsReady: false,
  vpnProfile: null,
  managerStatus: "Aguardando conexão",
  cancelImport: () => importController?.abort(),
  pauseBackgroundImport: () => {
    if (automaticImport) importController?.abort();
  },
  catalogLoading: false,
  catalogUpdating: false,
  catalogStage: "",
  firstImport: false,
  busy: false,
  message: "",
  load: async () => {
    const [sources, epg, settings] = await Promise.all([
      db.sources.toArray(),
      db.epg.where("end").above(Date.now() - 3600000).limit(4000).toArray(),
      db.settings.get("main"),
    ]);
    const stored = settings?.value;
    const merged = {
      ...defaults,
      ...stored,
      subtitles: { ...subtitleDefaults, ...stored?.subtitles },
    };
    if (!merged.tmdbToken.trim()) {
      merged.tmdbEnabled = false;
      merged.tmdbLibrarySync = false;
    }
    if (!stored?.visualVersion) {
      merged.visualVersion = 2;
      if (!stored?.accent || stored.accent === "#68ef9b")
        merged.accent = defaults.accent;
      await db.settings.put({ id: "main", value: merged });
    }
    try {
      localStorage.setItem(
        "top-player:appearance",
        JSON.stringify({ accent: merged.accent, theme: merged.theme }),
      );
    } catch {}
    set({
      sources,
      epg,
      settings: merged,
      settingsReady: true,
      catalogLoading: true,
      catalogProgress: undefined,
    });
    try {
      const started = Date.now();
      recordDiagnostic("catalog-read-start");
      const items = await loadCatalog(undefined, undefined, (done, total) => set({
        message: `Abrindo catálogo salvo: ${done} / ${total} blocos`,
        catalogProgress: Math.floor(done / total * 100),
      }));
      recordDiagnostic("catalog-read-done", { count: items.length, seconds: Math.round((Date.now() - started) / 1000) });
      loadedSeries.clear();
      markLoaded(items);
      setTimeout(() => void maintainCatalog(items), 5000);
      set({
        items,
        categoryHints: sources.flatMap((s) =>
          (s.categories || []).map((c) => ({
            sourceId: s.id,
            kind: c.kind,
            name: c.name,
          })),
        ),
        catalogLoading: false,
        catalogProgress: undefined,
        message: "",
      });
    } catch (error) {
      set({ catalogLoading: false, catalogProgress: undefined });
      throw error;
    }
  },
  refresh: async (s, automatic = false) => {
    if (get().busy || get().catalogLoading) return;
    recordDiagnostic("catalog-start", { count: get().items.length, code: automatic ? "AUTO" : "MANUAL" });
    importController = new AbortController();
    automaticImport = automatic;
    const signal = importController.signal;
    const candidate = { ...s };
    let committed = false;
    let imported: Media[] | undefined;
    let lastBatch = 0;
    let received = 0;
    set({
      busy: true,
      catalogUpdating: true,
      firstImport: !get().items.length,
      catalogProgress: undefined,
      catalogStage: "1 de 4 · Baixando e organizando a lista",
      failedImport: undefined,
      message: "Atualizando fonte…",
      sources: get().sources.some((x) => x.id === s.id)
        ? get().sources
        : get().sources.concat(s),
    });
    try {
      // Let the loading screen unmount catalogs and the player before downloading.
      await yieldToUI();
      const items = await importSource(candidate, {
        signal,
        onProgress: (percent) => set({ catalogProgress: candidate.type === "xtream" ? undefined : percent }),
        onBatch: (batch) => {
          received += batch.length;
          if (performance.now() - lastBatch > 750) {
            set({
              message: `Recebendo catálogo: ${received.toLocaleString("pt-BR")} registros`,
            });
            lastBatch = performance.now();
          }
        },
        onCategories: (kind, names) =>
          set({
            message: `Carregando ${kind === "live" ? "canais" : kind === "movie" ? "filmes" : "séries"}: ${names.length} categorias`,
          }),
      });
      imported = items;
      if (!items.length) throw Error("Catálogo vazio");
      set({ catalogProgress: undefined, catalogStage: "2 de 4 · Conferindo capas" });
      await completeCatalogArtwork(candidate, items, signal, (message) => set({ message }));
      signal.throwIfAborted();
      const total = items.length;
      candidate.catalogRevision = Date.now();
      candidate.updated = candidate.catalogRevision;
      candidate.classificationVersion = CLASSIFICATION_VERSION;
      for (const item of items) item.catalogRevision = candidate.catalogRevision;
      set({ message: "Organizando e validando catálogo…", catalogProgress: 0,
        catalogStage: "3 de 4 · Salvando a lista" });
      await replaceCatalog(
        s.id,
        items,
        (done, count) => set({
          catalogProgress: Math.min(99, Math.floor(done / Math.max(1, count) * 100)),
          message: done === count ? "Concluindo gravação do catálogo…" :
            `Preparando gravação: ${done.toLocaleString("pt-BR")} / ${count.toLocaleString("pt-BR")}`,
        }),
        signal,
        candidate,
      );
      committed = true;
      recordDiagnostic("catalog-saved", { count: total });
      await Promise.allSettled([...writes.values()]);
      // Release the previous source and reuse the validated rows. Reading and
      // decompressing the same catalog again is unnecessary after a successful save.
      set((state) => ({ items: state.items.filter((item) => item.sourceId !== s.id),
        catalogStage: "4 de 4 · Abrindo a biblioteca atualizada", catalogProgress: 0 }));
      await yieldToUI();
      const saved = await loadCatalog(undefined, s.id, (done, count) => set({
        message: `Abrindo catálogo validado: ${done} / ${count} blocos`,
        catalogProgress: Math.min(99, Math.floor(done / Math.max(1, count) * 100)),
      }), items);
      if (candidate.importReport) {
        candidate.importReport.stored = contentCounts(saved.filter(
          (item) => item.catalogRevision === candidate.catalogRevision,
        ));
        candidate.importReport.checkedAt = Date.now();
        if (JSON.stringify(candidate.importReport.counts) !== JSON.stringify(candidate.importReport.stored))
          candidate.importReport.warnings.push("stored-count-mismatch");
        void db.sources.update(s.id, { importReport: candidate.importReport }).catch(() => {});
      }
      set({ catalogProgress: 100, catalogStage: "Atualização concluída", message: `${total} itens importados` });
      await new Promise((resolve) => setTimeout(resolve, 300));
      markLoaded(saved);
      set((state) => ({
        items: [...state.items.filter((item) => item.sourceId !== s.id), ...saved],
        sources: state.sources.map((source) => source.id === s.id ? candidate : source),
        message: `${total} itens importados`,
        firstImport: false,
      }));
    } catch (error) {
      recordDiagnostic("catalog-error", { code: signal.aborted ? "ABORT" : "IMPORT" });
      const errorName = error instanceof Error ? error.name : "ImportError";
      const storageFull = String((error as any)?.message || "").includes(
        "QuotaExceededError",
      );
      console.warn("[TOP PLAYER] import failed", {
        errorType: errorName,
        storageFull,
        protocol: s.type,
        cancelled: signal.aborted,
      });
      set({
        failedImport: s,
        message: committed ? "Catálogo salvo. Não foi possível abri-lo." : signal.aborted
          ? "Importação cancelada; catálogo anterior preservado"
          : storageFull
            ? "Armazenamento insuficiente. Catálogo anterior preservado."
            : `Falha na importação (${errorName}). Catálogo anterior preservado.`,
      });
    } finally {
      if (imported) imported.length = 0;
      importController = undefined;
      automaticImport = false;
      set({
        busy: false,
        catalogUpdating: false,
        catalogStage: "",
        catalogProgress: undefined,
        categoryHints: get().sources.flatMap((source) =>
          (source.categories || []).map((c) => ({
            sourceId: source.id,
            kind: c.kind,
            name: c.name,
          })),
        ),
      });
    }
  },
  updateEpg: async (source) => {
    if (get().busy) return;
    set({ busy: true, message: "Atualizando EPG…" });
    try {
      const count = await importEpg(source);
      set({
        sources: await db.sources.toArray(),
        epg: await db.epg.where("end").above(Date.now() - 3600000).limit(4000).toArray(),
        message: `${count} programas de EPG importados`,
      });
    } catch {
      set({
        message:
          "Não foi possível atualizar o EPG. Catálogo e programação anterior preservados.",
      });
    } finally {
      set({ busy: false });
    }
  },
  ensureEpisodes: async (m) => {
    if (m.kind !== "series") return;
    const keys = seriesKeysFor(m);
    const missing = keys.filter((key) => !loadedSeries.has(key));
    if (!missing.length) return;
    const id = missing.join("\n");
    const running = pendingSeries.get(id);
    if (running) return running;
    const task = (async () => {
      const { items: episodes, loadedKeys } = await loadEpisodes(missing);
      missing.forEach((key) => loadedSeries.add(key));
      loadedKeys.forEach((key) => loadedSeries.add(key));
      if (!episodes.length) return;
      set((state) => {
        const fresh = new Map(episodes.map((item) => [item.id, item]));
        const items = state.items.map((item) => {
          const next = fresh.get(item.id);
          if (!next) return item;
          fresh.delete(item.id);
          return next;
        });
        return { items: fresh.size ? items.concat([...fresh.values()]) : items };
      });
    })().finally(() => pendingSeries.delete(id));
    pendingSeries.set(id, task);
    return task;
  },
  patch: async (m, p) => {
    const next = await persistMedia(m, {
      ...p,
      ...(p.kind ? { customized: true } : {}),
    });
    set({ items: replaceItem(get().items, next) });
  },
  saveProgress: async (m, p, publish = false) => {
    const next = await persistMedia(m, p);
    if (publish)
      set({ items: replaceItem(get().items, next) });
  },
  enrich: async (changes) => {
    const wanted = new Set(changes.map(({ item }) => item.id));
    const originals = new Map<string, Media>();
    for (const item of get().items)
      if (wanted.has(item.id)) {
        originals.set(item.id, item);
        if (originals.size === wanted.size) break;
      }
    const saved: Media[] = [];
    for (let offset = 0; offset < changes.length; offset += 100) {
      const batch = changes.slice(offset, offset + 100);
      await Promise.all(
        batch.map(({ item }) => writes.get(item.id)).filter(Boolean),
      );
      await db.transaction("rw", db.media, async () => {
        const previous = await db.media.bulkGet(
          batch.map(({ item }) => item.id),
        );
        const rows = batch.flatMap(({ item, changes, artworkOnly }, i) => {
          const current = { ...(originals.get(item.id) || item), ...previous[i] };
          if (artworkOnly && (!originals.has(item.id) || current.image !== item.image || current.metadataSource === "tmdb"))
            return [];
          return [{ ...current, ...changes }];
        });
        if (rows.length) {
          await db.media.bulkPut(rows);
          saved.push(...rows);
        }
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!saved.length) return;
    const byId = new Map(saved.map((m) => [m.id, m]));
    set({ items: get().items.map((m) => byId.get(m.id) || m) });
  },
  configure: async (patch) => {
    const previous = get().settings;
    const settings = {
      ...defaults,
      ...previous,
      ...patch,
      subtitles: {
        ...defaults.subtitles,
        ...previous.subtitles,
        ...patch.subtitles,
      },
    };
    if (!settings.tmdbToken.trim()) {
      settings.tmdbEnabled = false;
      settings.tmdbLibrarySync = false;
    }
    if (settings.accent !== previous.accent || settings.theme !== previous.theme) {
      try {
        localStorage.setItem(
          "top-player:appearance",
          JSON.stringify({ accent: settings.accent, theme: settings.theme }),
        );
      } catch {}
    }
    set({ settings });
    const write = settingsWrites
      .catch(() => {})
      .then(() => db.settings.put({ id: "main", value: settings }));
    settingsWrites = write;
    try {
      await write;
    } catch (error) {
      if (get().settings === settings) set({ settings: previous });
      throw error;
    }
  },
}));
