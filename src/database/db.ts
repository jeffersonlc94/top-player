import Dexie, { type Table } from "dexie";
import type { Media, Source, Programme, Settings } from "../models";
class Database extends Dexie {
  media!: Table<Media>;
  images!: Table<{ url: string; blob: Blob; size: number; touched: number }>;
  sources!: Table<Source>;
  epg!: Table<Programme>;
  settings!: Table<{ id: string; value: Settings }>;
  constructor() {
    super("top-player");
    this.version(1).stores({
      media: "id,sourceId,kind,category,tvgId,lastWatched,added",
      sources: "id",
      epg: "id,sourceId,channel,start,end",
      settings: "id",
    });
    this.version(2).stores({ images: "url,touched" });
  }
}
export const db = new Database();
export async function replaceCatalog(sourceId: string, items: Media[]) {
  await db.transaction("rw", db.media, async () => {
    const old = await db.media.where("sourceId").equals(sourceId).toArray();
    const state = new Map(old.map((m) => [m.id, m]));
    await db.media.where("sourceId").equals(sourceId).delete();
    await db.media.bulkPut(
      items.map((m) => ({
        ...m,
        favorite: state.get(m.id)?.favorite,
        position: state.get(m.id)?.position,
        lastWatched: state.get(m.id)?.lastWatched,
        watched: state.get(m.id)?.watched,
        added: state.get(m.id)?.added ?? m.added,
      })),
    );
  });
}
export async function trimCache(maxMB: number) {
  await db.epg
    .where("end")
    .below(Date.now() - 86400000)
    .delete();
  const items = await db.media.toArray();
  let bytes = new Blob([JSON.stringify(items)]).size;
  for (const m of items
    .filter((m) => !m.favorite && !m.lastWatched)
    .sort((a, b) => a.added - b.added)) {
    if (bytes <= maxMB * 1024 * 1024) break;
    bytes -= new Blob([JSON.stringify(m)]).size;
    await db.media.delete(m.id);
  }
}
