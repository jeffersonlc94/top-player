import { importEpg } from "../epg/refresh";
import { create } from "zustand";
import { db, replaceCatalog, trimCache, loadCatalog } from "../database/db";
import {
  defaults,
  subtitleDefaults,
  type Media,
  type Source,
  type Settings,
  type Programme,
} from "../models";
import { CLASSIFICATION_VERSION } from "../models/catalog";
import { contentCounts } from "../providers/diagnostics";
import { importSource } from "../providers";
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
  saveProgress: (
    m: Media,
    p: Partial<Media>,
    publish?: boolean,
  ) => Promise<void>;
  busy: boolean;
  message: string;
  load: () => Promise<void>;
  refresh: (s: Source) => Promise<void>;
  patch: (m: Media, p: Partial<Media>) => Promise<void>;
  enrich: (
    changes: { item: Media; changes: Partial<Media> }[],
  ) => Promise<void>;
  configure: (s: Partial<Settings>) => Promise<void>;
  updateEpg: (s: Source) => Promise<void>;
}
let importController: AbortController | undefined;
let settingsWrites: Promise<unknown> = Promise.resolve();
const writes = new Map<string, Promise<Media>>();
function persistMedia(m: Media, p: Partial<Media>) {
  const task = (writes.get(m.id) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const previous = await db.media.get(m.id);
      const original = m.tmdb
        ? useStore.getState().items.find((item) => item.id === m.id) || m
        : m;
      const next = { ...original, ...previous, ...p };
      await db.media.put(next);
      return next;
    });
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
  catalogLoading: false,
  busy: false,
  message: "",
  load: async () => {
    const [sources, epg, settings] = await Promise.all([
      db.sources.toArray(),
      db.epg.limit(4000).toArray(),
      db.settings.get("main"),
    ]);
    const stored = settings?.value;
    const merged = {
      ...defaults,
      ...stored,
      subtitles: { ...subtitleDefaults, ...stored?.subtitles },
    };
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
      categoryHints: sources.flatMap((s) =>
        (s.categories || []).map((c) => ({
          sourceId: s.id,
          kind: c.kind,
          name: c.name,
        })),
      ),
      epg,
      settings: merged,
      settingsReady: true,
      catalogLoading: true,
    });
    try {
      const items = await loadCatalog((items, complete) =>
        set({ items, catalogLoading: !complete }),
      );
      set({ items });
    } finally {
      set({ catalogLoading: false });
    }
  },
  refresh: async (s) => {
    if (get().busy || get().catalogLoading) return;
    importController = new AbortController();
    const signal = importController.signal;
    let before = get().items;
    const preview = before.every((m) => m.sourceId !== s.id);
    const memoryBounded = !preview && before.length > 30000;
    if (memoryBounded) {
      before = before.filter((m) => m.sourceId !== s.id);
      set({
        items: before,
        busy: true,
        message: "Preparando atualização do catálogo…",
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const candidate = { ...s };
    let provisional: Media[] = [];
    let imported: Media[] = [];
    let lastBatch = 0;
    set({
      busy: true,
      message: "Atualizando fonte…",
      sources: get().sources.some((x) => x.id === s.id)
        ? get().sources
        : get().sources.concat(s),
    });
    try {
      const items = await importSource(candidate, {
        signal,
        onBatch: (batch) => {
          if (!preview && !memoryBounded) return;
          provisional.push(...batch);
          if (performance.now() - lastBatch > 750) {
            set({
              items: before.concat(provisional),
              message: `Recebendo catálogo: ${provisional.length.toLocaleString("pt-BR")} registros`,
            });
            lastBatch = performance.now();
          }
        },
        onCategories: (kind, names) =>
          set({
            categoryHints: get()
              .categoryHints.filter(
                (h) => h.sourceId !== s.id || h.kind !== kind,
              )
              .concat(names.map((name) => ({ sourceId: s.id, kind, name }))),
            message: `Carregando ${kind === "live" ? "canais" : kind === "movie" ? "filmes" : "séries"}: ${names.length} categorias`,
          }),
      });
      imported = items;
      signal.throwIfAborted();
      provisional.length = 0;
      const total = items.length;
      candidate.catalogRevision = Date.now();
      for (const m of items) m.catalogRevision = candidate.catalogRevision;
      await replaceCatalog(
        s.id,
        items,
        (done, count) =>
          set({
            message: `Salvando catálogo: ${done.toLocaleString("pt-BR")} / ${count.toLocaleString("pt-BR")}`,
          }),
        signal,
      );
      items.length = 0;
      await db.sources.put({
        ...candidate,
        classificationVersion: CLASSIFICATION_VERSION,
        updated: Date.now(),
      });
      set({ message: "Organizando cache do catálogo…" });
      await trimCache(get().settings.cacheMB);
      if (memoryBounded || preview) set({ items: before });
      await get().load();
      if (candidate.importReport) {
        candidate.importReport.stored = contentCounts(
          get().items.filter(
            (m) =>
              m.sourceId === s.id &&
              m.catalogRevision === candidate.catalogRevision,
          ),
        );
        candidate.importReport.checkedAt = Date.now();
        if (
          JSON.stringify(candidate.importReport.counts) !==
          JSON.stringify(candidate.importReport.stored)
        )
          candidate.importReport.warnings.push("stored-count-mismatch");
        await db.sources.update(s.id, { importReport: candidate.importReport });
        console.info("[TOP PLAYER] import", {
          protocol: s.type,
          input: candidate.importReport.input,
          counts: candidate.importReport.counts,
          stored: candidate.importReport.stored,
          categories: candidate.importReport.categories,
          invalid: candidate.importReport.invalid,
          duplicates: candidate.importReport.duplicates,
          warnings: candidate.importReport.warnings,
        });
        set({ sources: await db.sources.toArray() });
      }
      let epgWarning = false;
      if (candidate.epg) {
        set({
          message: `${total.toLocaleString("pt-BR")} itens importados. Atualizando EPG…`,
        });
        try {
          await importEpg(candidate);
          set({ epg: await db.epg.limit(4000).toArray() });
        } catch {
          epgWarning = true;
        }
      }
      set({
        message: `${total} itens importados${epgWarning ? " · EPG indisponível; catálogo preservado" : ""}`,
      });
    } catch (error) {
      const errorName = error instanceof Error ? error.name : "ImportError";
      const storageFull = String((error as any)?.message || "").includes(
        "QuotaExceededError",
      );
      imported.length = 0;
      provisional.length = 0;
      if (memoryBounded) set({ items: before });
      console.warn("[TOP PLAYER] import failed", {
        errorType: errorName,
        storageFull,
        protocol: s.type,
        cancelled: signal.aborted,
      });
      if (memoryBounded) await get().load();
      else if (preview) set({ items: before });
      set({
        message: signal.aborted
          ? "Importação cancelada; catálogo anterior preservado"
          : storageFull
            ? "Armazenamento insuficiente. Catálogo anterior preservado."
            : `Falha na importação (${errorName}). Catálogo anterior preservado.`,
      });
    } finally {
      importController = undefined;
      set({
        busy: false,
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
        epg: await db.epg.limit(4000).toArray(),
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
  patch: async (m, p) => {
    const next = await persistMedia(m, {
      ...p,
      ...(p.kind ? { customized: true } : {}),
    });
    set({
      items: get().items.map((i) => (i.id === m.id ? next : i)),
    });
  },
  saveProgress: async (m, p, publish = false) => {
    const next = await persistMedia(m, p);
    if (publish)
      set({ items: get().items.map((i) => (i.id === m.id ? next : i)) });
  },
  enrich: async (changes) => {
    const originals = new Map(get().items.map((item) => [item.id, item]));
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
        const rows = batch.map(({ item, changes }, i) => ({
          ...(originals.get(item.id) || item),
          ...previous[i],
          ...changes,
        }));
        await db.media.bulkPut(rows);
        saved.push(...rows);
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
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
