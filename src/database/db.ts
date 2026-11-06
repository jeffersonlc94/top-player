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
async function mediaBatches(visit: (batch: Media[]) => void) {
  let last: string | undefined;
  for (;;) {
    const batch = last
      ? await db.media.where("id").above(last).limit(500).toArray()
      : await db.media.orderBy("id").limit(500).toArray();
    if (!batch.length) break;
    visit(batch);
    last = batch[batch.length - 1].id;
  }
}
export async function replaceCatalog(
  sourceId: string,
  items: Media[],
  progress?: (done: number, total: number) => void,
) {
  const prior = new Map<string, Partial<Media>>();
  const obsolete = new Set<string>();
  await mediaBatches((batch) => {
    for (const m of batch) {
      if (m.sourceId !== sourceId) continue;
      obsolete.add(m.id);
      prior.set(m.id, {
        added: m.added,
        ...(m.favorite || m.lastWatched || m.position || m.watched
          ? {
              favorite: m.favorite,
              position: m.position,
              lastWatched: m.lastWatched,
              watched: m.watched,
            }
          : {}),
      });
    }
  });
  for (let offset = 0; offset < items.length; offset += 5000) {
    const batch = items.slice(offset, offset + 5000).map((m) => {
      obsolete.delete(m.id);
      return { ...m, ...prior.get(m.id) };
    });
    await db.media.bulkPut(batch);
    progress?.(Math.min(offset + 5000, items.length), items.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const stale = [...obsolete];
  for (let offset = 0; offset < stale.length; offset += 5000)
    await db.media.bulkDelete(stale.slice(offset, offset + 5000));
}
export async function trimCache(maxMB: number) {
  await db.epg
    .where("end")
    .below(Date.now() - 86400000)
    .delete();
  let bytes = 0;
  const removable: { id: string; bytes: number; added: number }[] = [];
  await mediaBatches((batch) => {
    for (const m of batch) {
      const size = new Blob([JSON.stringify(m)]).size;
      bytes += size;
      if (!m.favorite && !m.lastWatched)
        removable.push({ id: m.id, bytes: size, added: m.added });
    }
  });
  const drop: string[] = [];
  for (const m of removable.sort((a, b) => a.added - b.added)) {
    if (bytes <= maxMB * 1048576) break;
    bytes -= m.bytes;
    drop.push(m.id);
  }
  for (let offset = 0; offset < drop.length; offset += 500)
    await db.media.bulkDelete(drop.slice(offset, offset + 500));
}
