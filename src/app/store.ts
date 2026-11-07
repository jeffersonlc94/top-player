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
      const next = { ...m, ...previous, ...p };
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
    const before = get().items;
    const preview = before.every((m) => m.sourceId !== s.id);
    let provisional: Media[] = [];
    let lastBatch = 0;
    set({
      busy: true,
      message: "Atualizando fonte…",
      sources: get().sources.some((x) => x.id === s.id)
        ? get().sources
        : get().sources.concat(s),
    });
    try {
      const items = await importSource(s, {
        signal,
        onBatch: (batch) => {
          if (!preview) return;
          provisional.push(...batch);
          if (performance.now() - lastBatch > 750) {
            set({ items: before.concat(provisional) });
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
      signal.throwIfAborted();
      const total = items.length;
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
      await db.sources.put({ ...s, updated: Date.now() });
      set({ message: "Organizando cache do catálogo…" });
      await trimCache(get().settings.cacheMB);
      await get().load();
      let epgWarning = false;
      if (s.epg) {
        set({
          message: `${total.toLocaleString("pt-BR")} itens importados. Atualizando EPG…`,
        });
        try {
          await importEpg(s);
          set({ epg: await db.epg.limit(4000).toArray() });
        } catch {
          epgWarning = true;
        }
      }
      set({
        message: `${total} itens importados${epgWarning ? " · EPG indisponível; catálogo preservado" : ""}`,
      });
    } catch {
      if (preview) set({ items: before });
      set({
        message: signal.aborted
          ? "Importação cancelada; catálogo anterior preservado"
          : "Falha na fonte. Verifique URL, autorização, formato e acesso de rede/CORS.",
      });
    } finally {
      importController = undefined;
      set({
        busy: false,
        categoryHints: get().categoryHints.filter((h) => h.sourceId !== s.id),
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
          ...item,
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
    try {
      localStorage.setItem(
        "top-player:appearance",
        JSON.stringify({ accent: settings.accent, theme: settings.theme }),
      );
    } catch {}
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
