import { importEpg } from "../epg/refresh";
import { create } from "zustand";
import { db, replaceCatalog, trimCache, loadCatalog } from "../database/db";
import {
  defaults,
  type Media,
  type Source,
  type Settings,
  type Programme,
} from "../models";
import { importSource } from "../providers";
interface State {
  items: Media[];
  sources: Source[];
  epg: Programme[];
  settings: Settings;
  busy: boolean;
  message: string;
  load: () => Promise<void>;
  refresh: (s: Source) => Promise<void>;
  patch: (m: Media, p: Partial<Media>) => Promise<void>;
  configure: (s: Settings) => Promise<void>;
  updateEpg: (s: Source) => Promise<void>;
}
export const useStore = create<State>((set, get) => ({
  items: [],
  sources: [],
  epg: [],
  settings: defaults,
  busy: false,
  message: "",
  load: async () => {
    const [items, sources, epg, settings] = await Promise.all([
      loadCatalog(),
      db.sources.toArray(),
      db.epg.toArray(),
      db.settings.get("main"),
    ]);
    set({ items, sources, epg, settings: settings?.value || defaults });
  },
  refresh: async (s) => {
    if (get().busy) return;
    set({ busy: true, message: "Atualizando fonte…" });
    try {
      const items = await importSource(s);
      const total = items.length;
      await replaceCatalog(s.id, items, (done, count) =>
        set({
          message: `Salvando catálogo: ${done.toLocaleString("pt-BR")} / ${count.toLocaleString("pt-BR")}`,
        }),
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
          set({ epg: await db.epg.toArray() });
        } catch {
          epgWarning = true;
        }
      }
      set({
        message: `${total} itens importados${epgWarning ? " · EPG indisponível; catálogo preservado" : ""}`,
      });
    } catch {
      set({
        message:
          "Falha na fonte. Verifique URL, autorização, formato e acesso de rede/CORS.",
      });
    } finally {
      set({ busy: false });
    }
  },
  updateEpg: async (source) => {
    if (get().busy) return;
    set({ busy: true, message: "Atualizando EPG…" });
    try {
      const count = await importEpg(source);
      set({
        epg: await db.epg.toArray(),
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
    const previous = await db.media.get(m.id);
    const next = {
      ...m,
      ...previous,
      ...p,
      ...(p.kind ? { customized: true } : {}),
    };
    await db.media.put(next);
    set({
      items: get().items.map((i) => (i.id === m.id ? next : i)),
    });
  },
  configure: async (settings) => {
    await db.settings.put({ id: "main", value: settings });
    set({ settings });
  },
}));
