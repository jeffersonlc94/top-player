import { create } from "zustand";
import { db, replaceCatalog, trimCache } from "../database/db";
import {
  defaults,
  type Media,
  type Source,
  type Settings,
  type Programme,
} from "../models";
import { importSource } from "../providers";
import { parseXMLTV } from "../epg/xmltv";
import { request, validUrl } from "../security/urls";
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
      db.media.toArray(),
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
      await replaceCatalog(s.id, items);
      if (s.epg) {
        validUrl(s.epg, s.allowHttp);
        const data = await parseXMLTV(
          await (await request(s.epg)).text(),
          s.id,
        );
        await db.transaction("rw", db.epg, async () => {
          await db.epg.where("sourceId").equals(s.id).delete();
          await db.epg.bulkPut(data);
        });
      }
      await db.sources.put({ ...s, updated: Date.now() });
      await trimCache(get().settings.cacheMB);
      await get().load();
      set({ message: `${items.length} itens importados` });
    } catch {
      set({
        message:
          "Falha na fonte. Verifique URL, autorização, formato e acesso de rede/CORS.",
      });
    } finally {
      set({ busy: false });
    }
  },
  patch: async (m, p) => {
    await db.media.update(m.id, p);
    set({
      items: get().items.map((i) => (i.id === m.id ? { ...i, ...p } : i)),
    });
  },
  configure: async (settings) => {
    await db.settings.put({ id: "main", value: settings });
    set({ settings });
  },
}));
