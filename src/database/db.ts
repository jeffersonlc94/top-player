import type { ItemPreferences } from "../player/preferences";
import { timeSlice, measured } from "../performance/tasks";
import { normalizeMedia } from "../models/catalog";
import Dexie, { type Table } from "dexie";
import type { Media, Source, Programme, Settings } from "../models";
interface CatalogChunk {
  id: string;
  sourceId: string;
  payload: Blob;
  compressed: boolean;
  count: number;
  updated: number;
}
export interface EpgChunk {
  id: string;
  sourceId: string;
  generation: string;
  channel: string;
  start: number;
  end: number;
  payload: Blob;
  compressed: boolean;
  count: number;
}
export interface EpgChannel {
  id: string;
  sourceId: string;
  generation: string;
  channel: string;
  key: string;
  aliases: string[];
  names: string[];
}
class Database extends Dexie {
  playerPrefs!: Table<{ id: string; value: ItemPreferences }>;
  media!: Table<Media>;
  catalog!: Table<CatalogChunk>;
  images!: Table<{
    url: string;
    blob: Blob;
    size: number;
    touched: number;
    fetched?: number;
  }>;
  sources!: Table<Source>;
  epg!: Table<Programme>;
  epgChunks!: Table<EpgChunk>;
  epgChannels!: Table<EpgChannel>;
  epgState!: Table<{
    sourceId: string;
    generation: string;
    count: number;
    start: number;
    end: number;
  }>;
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
    this.version(3).stores({ catalog: "id,sourceId,updated" });
    this.version(4).stores({ playerPrefs: "id" });
    this.version(5).stores({
      epg: "id,sourceId,channel,start,end,[sourceId+channel+end]",
      epgChunks: "id,sourceId,generation,[sourceId+generation+channel]",
      epgChannels: "id,sourceId,generation,[sourceId+generation+key],*aliases",
      epgState: "sourceId",
    });
  }
}
export const db = new Database();
async function encode(items: Media[]) {
  const blob = new Blob([JSON.stringify(items)], { type: "application/json" });
  if (typeof CompressionStream === "function")
    return {
      payload: await new Response(
        blob.stream().pipeThrough(new CompressionStream("gzip")),
      ).blob(),
      compressed: true,
    };
  return { payload: blob, compressed: false };
}
async function decode(chunk: CatalogChunk): Promise<Media[]> {
  const response = chunk.compressed
    ? new Response(
        chunk.payload.stream().pipeThrough(new DecompressionStream("gzip")),
      )
    : new Response(chunk.payload);
  return response.json();
}
const hasPersonal = (m: Media) =>
  !!(
    m.favorite ||
    m.lastWatched ||
    m.position ||
    m.watched ||
    m.customized ||
    m.artworkChecked ||
    m.metadataChecked
  );
async function mediaBatches(visit: (batch: Media[]) => void) {
  let last: string | undefined;
  for (;;) {
    const batch = last
      ? await db.media.where("id").above(last).limit(5000).toArray()
      : await db.media.orderBy("id").limit(5000).toArray();
    if (!batch.length) break;
    visit(batch);
    last = batch[batch.length - 1].id;
  }
}
export async function loadCatalog(
  onBatch?: (items: Media[], complete: boolean) => void,
) {
  const cooperate = timeSlice();
  let lastPublished = 0;
  const sources = new Map((await db.sources.toArray()).map((s) => [s.id, s]));
  const overlays = new Map((await db.media.toArray()).map((m) => [m.id, m]));
  const items = new Map<string, Media>();
  for (const m of overlays.values())
    items.set(m.id, normalizeMedia(m, sources.get(m.sourceId)));
  if (items.size) onBatch?.([...items.values()], false);
  const keys = await db.catalog.toCollection().primaryKeys();
  for (const key of keys) {
    const chunk = await db.catalog.get(key);
    if (!chunk) continue;
    for (const original of await measured("catalog.decode", () =>
      decode(chunk),
    )) {
      const base = normalizeMedia(original, sources.get(original.sourceId));
      const personal = overlays.get(base.id);
      items.set(
        base.id,
        personal
          ? {
              ...base,
              favorite: personal.favorite,
              position: personal.position,
              watched: personal.watched,
              lastWatched: personal.lastWatched,
              duration: base.duration || personal.duration,
              url: base.url || personal.url,
              metadataChecked: personal.metadataChecked,
              artworkChecked: personal.artworkChecked,
              metadataSource: personal.metadataSource,
              trailer: personal.trailer || base.trailer,
              image:
                personal.metadataSource === "provider" ||
                personal.artworkChecked
                  ? personal.image || base.image
                  : base.image || personal.image,
              description:
                personal.metadataSource === "provider" ||
                personal.artworkChecked
                  ? personal.description || base.description
                  : base.description || personal.description,
              year: base.year || personal.year,
              banner: personal.banner || base.banner,
              genre: personal.genre || base.genre,
              ageRating: personal.ageRating || base.ageRating,
              cast: personal.cast || base.cast,
              director: personal.director || base.director,
              rating: personal.rating ?? base.rating,
              variants: { ...base.variants, ...personal.variants },
              tvgId: personal.tvgId || base.tvgId,
              ...(personal.customized ? { customized: true } : {}),
            }
          : base,
      );
      overlays.delete(base.id);
      await cooperate();
    }
    if (
      onBatch &&
      (lastPublished === 0 || performance.now() - lastPublished > 1000)
    ) {
      onBatch([...items.values()], false);
      lastPublished = performance.now();
    }
  }
  for (const m of overlays.values())
    items.set(m.id, normalizeMedia(m, sources.get(m.sourceId)));
  const result = [...items.values()];
  onBatch?.(result, true);
  return result;
}
export async function replaceCatalog(
  sourceId: string,
  items: Media[],
  progress?: (done: number, total: number) => void,
  signal?: AbortSignal,
) {
  const added = new Map<string, number>();
  const personal: Media[] = [];
  const legacyIds: string[] = [];
  const prefix = sourceId + ":";
  let safeRange = true;
  progress?.(0, items.length);
  await mediaBatches((batch) => {
    for (const m of batch) {
      if (m.sourceId === sourceId) {
        added.set(m.id, m.added);
        legacyIds.push(m.id);
        if (!m.id.startsWith(prefix)) safeRange = false;
        if (hasPersonal(m)) personal.push(m);
      } else if (m.id.startsWith(prefix)) safeRange = false;
    }
  });
  const previous = await db.catalog
    .where("sourceId")
    .equals(sourceId)
    .toArray();
  for (const chunk of previous)
    for (const m of await decode(chunk))
      if (!added.has(m.id)) added.set(m.id, m.added);
  const personalByUrl = new Map(
    personal.filter((m) => m.url).map((m) => [m.url + "\n" + m.category, m]),
  );
  const migrated = items.flatMap((m) => {
    const old = personalByUrl.get(m.url + "\n" + m.category);
    return old && old.id !== m.id
      ? [
          {
            ...old,
            ...m,
            favorite: old.favorite,
            position: old.position,
            lastWatched: old.lastWatched,
            watched: old.watched,
            added: old.added,
          },
        ]
      : [];
  });
  const migratedUrls = new Set(migrated.map((m) => m.url + "\n" + m.category));
  const preserved = personal
    .filter((m) => !migratedUrls.has(m.url + "\n" + m.category))
    .concat(migrated);
  const prepared: CatalogChunk[] = [];
  const retained = new Set<string>();
  for (let offset = 0; offset < items.length; offset += 5000) {
    signal?.throwIfAborted();
    const batch = items
      .slice(offset, offset + 5000)
      .map((m) => ({ ...m, added: added.get(m.id) ?? m.added }));
    const id = prefix + Math.floor(offset / 5000);
    prepared.push({
      id,
      sourceId,
      ...(await measured("catalog.encode", () => encode(batch))),
      count: batch.length,
      updated: Date.now(),
    });
    retained.add(id);
    progress?.(Math.min(offset + 5000, items.length), items.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  signal?.throwIfAborted();
  await db.transaction("rw", db.media, db.catalog, async () => {
    if (safeRange)
      await db.media
        .where("id")
        .between(prefix, prefix + "\uffff", true, true)
        .delete();
    else await db.media.bulkDelete(legacyIds);
    if (preserved.length) await db.media.bulkPut(preserved);
    await db.catalog.bulkPut(prepared);
    await db.catalog.bulkDelete(
      previous.filter((c) => !retained.has(c.id)).map((c) => c.id),
    );
  });
}

export async function trimCache(maxMB: number) {
  await db.epg
    .where("end")
    .below(Date.now() - 86400000)
    .delete();
  const chunks = await db.catalog.orderBy("updated").toArray();
  let bytes = chunks.reduce((sum, chunk) => sum + chunk.payload.size, 0);
  const encoder = new TextEncoder();
  const removable: { id: string; bytes: number; added: number }[] = [];
  await mediaBatches((batch) => {
    for (const m of batch) {
      const size = encoder.encode(JSON.stringify(m)).length;
      bytes += size;
      if (!hasPersonal(m))
        removable.push({ id: m.id, bytes: size, added: m.added });
    }
  });
  const drop: string[] = [];
  for (const m of removable.sort((a, b) => a.added - b.added)) {
    if (bytes <= maxMB * 1048576) break;
    bytes -= m.bytes;
    drop.push(m.id);
  }
  for (let i = 0; i < drop.length; i += 5000)
    await db.media.bulkDelete(drop.slice(i, i + 5000));
  for (const chunk of chunks) {
    if (bytes <= maxMB * 1048576) break;
    await db.catalog.delete(chunk.id);
    bytes -= chunk.payload.size;
  }
}
