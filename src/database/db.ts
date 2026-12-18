import type { ItemPreferences } from "../player/preferences";
import { timeSlice, measured } from "../performance/tasks";
import { normalizeMedia } from "../models/catalog";
import { sharedPosterUrls, usablePoster } from "../services/artwork";
import Dexie, { type Table } from "dexie";
import type { Media, Source, Programme, Settings } from "../models";
interface CatalogChunk {
  id: string;
  sourceId: string;
  payload: Blob;
  compressed: boolean;
  count: number;
  updated: number;
  /** Só em blocos de episódios: as séries que o bloco contém (ver seriesKeysFor). */
  seriesKeys?: string[];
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
  vpnProfiles!: Table<{ id: string; name: string; config: string }>;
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
    this.version(6).stores({
      media:
        "id,sourceId,kind,category,tvgId,lastWatched,added,[sourceId+kind+externalId],[sourceId+kind+categoryId]",
    });
    this.version(7).stores({ vpnProfiles: "id" });
    // Episódios ficam em blocos próprios, achados pela série, e não entram na abertura do app.
    this.version(8).stores({ catalog: "id,sourceId,updated,*seriesKeys" });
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
  if (!chunk.compressed) return JSON.parse(await chunk.payload.text());
  return new Response(
    chunk.payload.stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
const hasPersonal = (m: Media) =>
  !!(
    m.favorite ||
    m.lastWatched ||
    m.position ||
    m.watched ||
    m.customized ||
    m.artworkChecked ||
    m.tmdb ||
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
function sameMediaType(a: Media, b: Media) {
  return a.kind === b.kind && !!a.episode === !!b.episode;
}

function compatibleMediaIdentity(a: Media, b: Media) {
  return a.sourceId === b.sourceId &&
    !(a.providerId && b.providerId && a.providerId !== b.providerId) &&
    !(a.year && b.year && a.year !== b.year);
}

/** Chave de série usada para achar episódios: pelo id da série ou, sem ele, pelo nome + categoria. */
export function seriesKeysFor(m: Pick<Media, "sourceId" | "id" | "kind" | "episode" | "seriesId" | "series" | "title" | "category">): string[] {
  if (m.kind !== "series") return [];
  const byName = `${m.sourceId}|name:${m.series || m.title}|${m.category}`;
  if (m.episode) return [m.seriesId ? `${m.sourceId}|id:${m.seriesId}` : byName];
  return [`${m.sourceId}|id:${m.seriesId || m.id}`, byName];
}
const EPISODE_CHUNK = /:e\d+$/;
export const isEpisodeChunk = (key: string) => EPISODE_CHUNK.test(key);
/** Versão do formato dos blocos: 2 = episódios separados dos títulos. */
export const CATALOG_LAYOUT = 2;

/**
 * Divide o catálogo em blocos: títulos (filmes, séries, canais) de 1.500 em 1.500 e
 * episódios agrupados por série, em blocos de até 800, para abrir uma série sem ler o resto.
 */
async function buildChunks(
  sourceId: string,
  items: Media[],
  prepare: (m: Media) => Media,
  progress?: (done: number, total: number) => void,
  signal?: AbortSignal,
) {
  const prefix = sourceId + ":";
  const titles: Media[] = [], episodes: Media[] = [];
  for (const m of items) (m.kind === "series" && m.episode ? episodes : titles).push(m);
  // Capa da série vinda do primeiro episódio com imagem, já que os episódios não sobem na abertura.
  const covers = new Map<string, string>();
  for (const m of episodes)
    if (m.image) for (const key of seriesKeysFor(m)) if (!covers.has(key)) covers.set(key, m.image);
  const key = (m: Media) => seriesKeysFor(m)[0];
  episodes.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 :
    (a.season || 0) - (b.season || 0) || (a.episode || 0) - (b.episode || 0));
  const groups: { id: string; rows: Media[]; seriesKeys?: string[] }[] = [];
  for (let offset = 0; offset < titles.length; offset += 1500)
    groups.push({ id: prefix + Math.floor(offset / 1500), rows: titles.slice(offset, offset + 1500) });
  let current: Media[] = [], keys = new Set<string>(), index = 0;
  const flush = () => {
    if (current.length) groups.push({ id: `${prefix}e${index++}`, rows: current, seriesKeys: [...keys] });
    current = [];
    keys = new Set();
  };
  for (let i = 0; i < episodes.length;) {
    // Uma série inteira fica no mesmo bloco sempre que couber.
    const k = key(episodes[i]);
    let end = i;
    while (end < episodes.length && key(episodes[end]) === k) end++;
    if (current.length && current.length + (end - i) > 800) flush();
    for (; i < end; i++) current.push(episodes[i]);
    keys.add(k);
    if (current.length >= 800) flush();
  }
  flush();
  const total = items.length;
  let done = 0;
  const prepared: CatalogChunk[] = [];
  for (const group of groups) {
    signal?.throwIfAborted();
    const batch = group.rows.map((m) => {
      const copy = prepare(m);
      if (copy.kind === "series" && !copy.episode && !copy.image) {
        const cover = seriesKeysFor(copy).map((k) => covers.get(k)).find(Boolean);
        if (cover) copy.image = cover;
      }
      return copy;
    });
    prepared.push({
      id: group.id,
      sourceId,
      ...(await measured("catalog.encode", () => encode(batch))),
      count: batch.length,
      updated: Date.now(),
      ...(group.seriesKeys ? { seriesKeys: group.seriesKeys } : {}),
    });
    done += batch.length;
    progress?.(Math.min(done, total), total);
    await new Promise((r) => setTimeout(r, 0));
  }
  return prepared;
}

/** Episódios das séries pedidas, já mesclados com favoritos e progresso. */
export async function loadEpisodes(keys: string[]) {
  const chunks = keys.length ? await db.catalog.where("seriesKeys").anyOf(keys).toArray() : [];
  const unique = [...new Map(chunks.map((c) => [c.id, c])).values()];
  const sources = new Map((await db.sources.toArray()).map((s) => [s.id, s]));
  const rows = (await Promise.all(unique.map((chunk) => measured("catalog.episodes", () => decode(chunk))))).flat();
  const stored = await db.media.bulkGet(rows.map((m) => m.id));
  const empty = new Set<string>();
  const items = rows.map((original, i) =>
    mergeStored(normalizeMedia(original, sources.get(original.sourceId)), stored[i], sources, empty));
  return { items, loadedKeys: unique.flatMap((chunk) => chunk.seriesKeys || []) };
}

/** Regrava o catálogo de uma fonte no formato novo, a partir dos itens já em memória. */
export async function rechunkCatalog(sourceId: string, items: Media[]) {
  const previous = await db.catalog.where("sourceId").equals(sourceId).primaryKeys();
  const prepared = await buildChunks(sourceId, items, (m) => ({ ...m }));
  const retained = new Set(prepared.map((c) => c.id));
  await db.transaction("rw", db.catalog, db.sources, async () => {
    await db.catalog.bulkPut(prepared);
    await db.catalog.bulkDelete(previous.filter((id) => !retained.has(id)));
    await db.sources.update(sourceId, { catalogLayout: CATALOG_LAYOUT });
  });
}

/** Registro pessoal que só existe para lembrar a capa conferida, sem nada do usuário. */
export function artworkOnly(m: Media) {
  // favorite: false é resto de versões antigas e equivale a "não favorito".
  return !!m.artworkChecked && m.favorite !== true && !m.position && !m.watched &&
    !m.lastWatched && !m.customized && !m.tmdb && !m.metadataSource && !m.metadataChecked &&
    !m.providerTmdbId && !m.episode;
}

/**
 * Leva a capa conferida para dentro dos blocos do catálogo e apaga os registros pessoais
 * que só existiam para isso. Cada um era uma cópia inteira do item e todos eram lidos na abertura.
 */
export async function foldArtworkOverlays(minimum = 200) {
  const candidates = (await db.media.toArray()).filter(artworkOnly);
  if (candidates.length < minimum) return 0;
  const bySource = new Map<string, Map<string, Media>>();
  for (const m of candidates) {
    let rows = bySource.get(m.sourceId);
    if (!rows) bySource.set(m.sourceId, (rows = new Map()));
    rows.set(m.id, m);
  }
  let folded = 0;
  for (const [sourceId, overlays] of bySource) {
    const keys = ((await db.catalog.where("sourceId").equals(sourceId).primaryKeys()) as string[])
      .filter((key) => !isEpisodeChunk(key));
    const changed: CatalogChunk[] = [];
    const applied: string[] = [];
    for (const key of keys) {
      const chunk = await db.catalog.get(key);
      if (!chunk) continue;
      const rows = await decode(chunk);
      let dirty = false;
      for (const row of rows) {
        const overlay = overlays.get(row.id);
        if (!overlay || row.kind !== overlay.kind) continue;
        row.artworkChecked = overlay.artworkChecked;
        if (overlay.image) row.image = overlay.image;
        if (overlay.providerId) row.providerId = overlay.providerId;
        applied.push(row.id);
        dirty = true;
      }
      if (dirty) changed.push({ ...chunk, ...(await encode(rows)), updated: Date.now() });
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!changed.length) continue;
    await db.transaction("rw", db.media, db.catalog, async () => {
      // Algo pode ter virado favorito ou progresso enquanto isso: esses continuam pessoais.
      const current = await db.media.bulkGet(applied);
      const removable = current.filter((m): m is Media => !!m && artworkOnly(m)).map((m) => m.id);
      await db.catalog.bulkPut(changed);
      await db.media.bulkDelete(removable);
      folded += removable.length;
    });
  }
  return folded;
}

/** Junta o item da lista com o registro pessoal (favorito, progresso, metadados verificados). */
function mergeStored(
  base: Media,
  stored: Media | undefined,
  sources: Map<string, Source>,
  generic: ReadonlySet<string>,
): Media {
  const personal = stored && sameMediaType(base, normalizeMedia(stored, sources.get(base.sourceId))) &&
    compatibleMediaIdentity(base, stored) ? stored : undefined;
  const image = (base.kind === "movie" || base.kind === "series") &&
    !usablePoster(personal?.image, base.title, generic)
    ? usablePoster(base.image, base.title, generic) || personal?.image
    : personal?.image;
  return personal
      ? {
          ...base,
          ...(!base.providerId && personal.providerId ? { providerId: personal.providerId } : {}),
          ...(base.kind === "series" && !base.episode &&
            personal.metadataSource === "provider" && /^\d+$/.test(personal.externalId)
            ? { externalId: personal.externalId } : {}),
          favorite: personal.favorite,
          position: personal.position,
          watched: personal.watched,
          lastWatched: personal.lastWatched,
          duration: base.duration || personal.duration,
          url: base.url || personal.url,
          metadataChecked: personal.metadataChecked,
          artworkChecked: personal.artworkChecked,
          tmdb: personal.tmdb,
          providerTmdbId: personal.providerTmdbId,
          metadataSource: personal.metadataSource,
          trailer: personal.trailer || base.trailer,
          image:
            personal.metadataSource === "provider" ||
            personal.artworkChecked
              ? image || base.image
              : base.image || image,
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
      : base;
}

export async function loadCatalog(
  onBatch?: (items: Media[], complete: boolean) => void,
  sourceId?: string,
  progress?: (done: number, total: number) => void,
  preparedItems?: Media[],
) {
  const cooperate = timeSlice();
  let decodedRecords = 0;
  let lastPublished = 0;
  const sources = new Map((await db.sources.toArray()).map((s) => [s.id, s]));
  const overlays = new Map((await (sourceId
    ? db.media.where("sourceId").equals(sourceId).toArray()
    : db.media.toArray())).map((m) => [m.id, m]));
  const generic = sharedPosterUrls(overlays.values());
  const items = new Map<string, Media>();
  for (const m of overlays.values())
    items.set(m.id, normalizeMedia(m, sources.get(m.sourceId)));
  if (items.size) onBatch?.([...items.values()], false);
  const keys = (preparedItems ? [] : await (sourceId ? db.catalog.where("sourceId").equals(sourceId) : db.catalog.toCollection()).primaryKeys())
    .filter((key) => !isEpisodeChunk(key));
  // Séries que têm episódios guardados à parte (o índice basta, sem abrir os blocos).
  const indexedSeries = preparedItems ? [] : (await db.catalog.orderBy("seriesKeys").uniqueKeys()) as string[];
  let read = 0;
  // The M3U importer appends series cards after the episode records.
  const lastChunks = new Map<string, string>();
  for (const key of keys) {
    const separator = key.lastIndexOf(":");
    const source = key.slice(0, separator);
    if (sources.get(source)?.type !== "m3u") continue;
    const previous = lastChunks.get(source);
    if (!previous || Number(key.slice(separator + 1)) > Number(previous.slice(separator + 1)))
      lastChunks.set(source, key);
  }
  const priority = new Set(lastChunks.values());
  const orderedKeys = [...priority, ...keys.filter((key) => !priority.has(key))];
  const totalChunks = preparedItems ? Math.ceil(preparedItems.length / 1500) : orderedKeys.length;
  if (totalChunks) progress?.(0, totalChunks);
  async function* readChunks() {
    if (preparedItems) {
      for (let offset = 0; offset < preparedItems.length; offset += 1500)
        yield preparedItems.slice(offset, offset + 1500);
      return;
    }
    for (let offset = 0; offset < orderedKeys.length; offset += 3)
      for (const chunk of await db.catalog.bulkGet(orderedKeys.slice(offset, offset + 3)))
        if (chunk) yield await measured("catalog.decode", () => decode(chunk));
  }
  for await (const chunk of readChunks()) {
    for (const original of chunk) {
      const base = normalizeMedia(original, sources.get(original.sourceId));
      items.set(base.id, mergeStored(base, overlays.get(base.id), sources, generic));
      overlays.delete(base.id);
      if (++decodedRecords % 128 === 0) await cooperate();
    }
    if (++read === totalChunks || read % 3 === 0) progress?.(read, totalChunks);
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
  const seriesWithEpisodes = new Set<string>();
  for (const key of indexedSeries) {
    const marker = key.indexOf("|id:");
    if (marker >= 0) seriesWithEpisodes.add(key.slice(marker + 4));
  }
  for (const item of items.values())
    if (item.kind === "series" && item.episode && item.seriesId)
      seriesWithEpisodes.add(item.seriesId);
  const result = [...items.values()].filter((item) =>
    item.kind !== "series" || item.episode || item.customized ||
    !item.id.startsWith(item.sourceId + ":m3u:series-root:") ||
    seriesWithEpisodes.has(item.id),
  );
  onBatch?.(result, true);
  return result;
}
export async function replaceCatalog(
  sourceId: string,
  items: Media[],
  progress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  source?: Source,
) {
  const cooperate = timeSlice();
  const sourceConfig = source || await db.sources.get(sourceId);
  let processed = 0;
  const checkpoint = async () => {
    signal?.throwIfAborted();
    await cooperate();
  };
  const added = new Map<string, number>();
  const personal: Media[] = [];
  const originalOverlays = new Map<string, Media>();
  const legacyIds: string[] = [];
  const prefix = sourceId + ":";
  let safeRange = true;
  progress?.(0, items.length);
  await mediaBatches((batch) => {
    for (const m of batch) {
      if (m.sourceId === sourceId) {
        originalOverlays.set(m.id, m);
        added.set(m.id, m.added);
        legacyIds.push(m.id);
        if (!m.id.startsWith(prefix)) safeRange = false;
        if (hasPersonal(m) || typeof m.favorite === "boolean") personal.push(m);
      } else if (m.id.startsWith(prefix)) safeRange = false;
    }
  });
  const previous = await db.catalog
    .where("sourceId")
    .equals(sourceId)
    .primaryKeys();
  const incoming = new Map<string, Media>();
  for (const m of items) {
    if (incoming.has(m.id)) throw Error("Identificador de catálogo duplicado");
    incoming.set(m.id, m);
    if (++processed % 256 === 0) await checkpoint();
  }
  const rawIds = new Set(personal.map((m) => m.id));
  const genericOverlays = sharedPosterUrls(personal);
  for (const key of previous) {
    await checkpoint();
    const chunk = await db.catalog.get(key);
    if (!chunk) continue;
    for (const old of await decode(chunk)) {
      if (++processed % 256 === 0) await checkpoint();
      const current = incoming.get(old.id);
      if (!current) {
        if (
          (old.favorite ||
            old.lastWatched ||
            old.position ||
            old.watched ||
            old.customized) &&
          !rawIds.has(old.id)
        ) {
          personal.push(old);
          rawIds.add(old.id);
        }
        continue;
      }
      if (!sameMediaType(current, normalizeMedia(old, sourceConfig)) ||
          !compatibleMediaIdentity(current, old)) continue;
      if (!added.has(current.id)) current.added = old.added;
      if (!hasPersonal(old)) continue;
      if (old.kind === current.kind) {
        const authoritative = !!(old.metadataSource || old.artworkChecked);
        Object.assign(current, {
          image: current.image || usablePoster(old.image, old.title, genericOverlays),
          description: authoritative
            ? old.description || current.description
            : current.description || old.description,
          duration: current.duration || old.duration,
          year: current.year || old.year,
          genre: current.genre || old.genre,
          banner: old.banner || current.banner,
          cast: old.cast || current.cast,
          director: old.director || current.director,
          rating: old.rating ?? current.rating,
          metadataSource: old.metadataSource,
          metadataChecked: old.metadataChecked,
          artworkChecked: old.artworkChecked,
        });
      }
      Object.assign(current, {
        tmdb: old.tmdb,
        favorite: old.favorite ?? current.favorite,
        position: old.position ?? current.position,
        lastWatched: old.lastWatched ?? current.lastWatched,
        watched: old.watched ?? current.watched,
        customized: old.customized ?? current.customized,
      });
    }
  }
  rawIds.clear();
  const byId = new Map(personal.map((m) => [m.id, m]));
  const byAddress = new Map<string, Media[]>(),
    byUrl = new Map<string, Media[]>(),
    byRoot = new Map<string, Media[]>();
  const mediaType = (item: Media) => {
    const identified = normalizeMedia(item, sourceConfig);
    return identified.kind + (identified.episode ? ":episode" : ":title");
  };
  const urlKey = (item: Media) => JSON.stringify([mediaType(item), item.url]);
  const addressKey = (item: Media) => JSON.stringify([urlKey(item), item.categoryId || item.category]);
  const rootKey = (item: Media) => JSON.stringify([
    mediaType(item), item.title, item.year || "", item.categoryId || item.category,
  ]);
  const append = (map: Map<string, Media[]>, key: string, m: Media) => {
    const rows = map.get(key);
    if (rows) rows.push(m);
    else map.set(key, [m]);
  };
  for (const m of personal) {
    if (++processed % 256 === 0) await checkpoint();
    if (m.url) {
      append(byAddress, addressKey(m), m);
      append(byUrl, urlKey(m), m);
    } else if (m.kind === "series")
      append(byRoot, rootKey(m), m);
  }
  const newUrlCounts = new Map<string, number>(),
    newAddressCounts = new Map<string, number>(),
    newRootCounts = new Map<string, number>();
  for (const m of items) {
    if (++processed % 256 === 0) await checkpoint();
    if (m.url) {
      const url = urlKey(m), address = addressKey(m);
      if (byUrl.has(url)) newUrlCounts.set(url, (newUrlCounts.get(url) || 0) + 1);
      if (byAddress.has(address)) newAddressCounts.set(address, (newAddressCounts.get(address) || 0) + 1);
    }
    else if (!m.url) {
      const key = rootKey(m);
      if (byRoot.has(key))
        newRootCounts.set(key, (newRootCounts.get(key) || 0) + 1);
    }
  }
  const userData = (m: Media) =>
    !!(m.favorite || m.lastWatched || m.position || m.watched || m.customized);
  const consumed = new Set<string>(),
    migrated: Media[] = [];
  const replacements = new Map<string, Media>();
  for (const m of items) {
    if (++processed % 256 === 0) await checkpoint();
    const direct = byId.get(m.id);
    const address = addressKey(m), url = urlKey(m), root = rootKey(m);
    const candidates = direct && mediaType(direct) === mediaType(m)
      ? [direct]
      : m.url
        ? (newAddressCounts.get(address) === 1 ? byAddress.get(address) : undefined) ||
          (newUrlCounts.get(url) === 1 ? byUrl.get(url) : undefined)
        : newRootCounts.get(root) === 1 && byRoot.get(root)?.length === 1
          ? byRoot.get(root)
          : undefined;
    const matches = candidates?.filter((old) =>
      !consumed.has(old.id) &&
      !(sourceConfig?.type === "xtream" && old.externalId !== m.externalId) &&
      compatibleMediaIdentity(m, old),
    );
    if (!matches?.length) {
      if (userData(m)) migrated.push(m);
      continue;
    }
    const old = [...matches].sort(
      (a, b) => (b.lastWatched || 0) - (a.lastWatched || 0),
    )[0];
    matches.forEach((row) => consumed.add(row.id));
    const enriched: Media = {
      ...old,
      ...m,
      duration: m.duration || old.duration,
      year: m.year || old.year,
      genre: m.genre || old.genre,
      banner: old.banner || m.banner,
      cast: old.cast || m.cast,
      director: old.director || m.director,
      rating: old.rating ?? m.rating,
      variants: { ...m.variants, ...old.variants },
      favorite: matches.some((row) => row.favorite === true)
        ? true
        : matches.some((row) => row.favorite === false)
          ? false
          : m.favorite,
      position: old.position ?? m.position,
      lastWatched: old.lastWatched ?? m.lastWatched,
      watched: old.watched ?? m.watched,
      added: Math.min(m.added, ...matches.map((row) => row.added)),
      image: m.image || usablePoster(old.image, old.title, genericOverlays),
      description:
        old.metadataSource === "provider"
          ? old.description || m.description
          : m.description || old.description,
      ...(old.kind !== m.kind
        ? {
            image: m.image,
            description: m.description,
            banner: m.banner,
            genre: m.genre,
            cast: m.cast,
            director: m.director,
            rating: m.rating,
            metadataSource: undefined,
            metadataChecked: undefined,
            artworkChecked: undefined,
          }
        : {}),
    };
    Object.assign(m, enriched);
    matches.forEach((row) => replacements.set(row.id, m));
    if (matches.some(userData) || userData(m)) migrated.push(m);
  }
  const preserved = personal
    .filter((m) => !incoming.has(m.id) && !consumed.has(m.id) && userData(m))
    .concat(migrated);
  const prepared = await buildChunks(sourceId, items, (m) => {
    m.added = added.get(m.id) ?? m.added;
    return { ...m };
  }, progress, signal);
  const retained = new Set(prepared.map((chunk) => chunk.id));
  signal?.throwIfAborted();
  await db.transaction("rw", db.media, db.catalog, db.sources, async () => {
    signal?.throwIfAborted();
    const saved = new Map(preserved.map((item) => [item.id, item]));
    const currentOverlays = await db.media.where("sourceId").equals(sourceId).toArray();
    for (const current of currentOverlays) {
      const sameId = incoming.get(current.id);
      if (sameId && (!sameMediaType(sameId, normalizeMedia(current, sourceConfig)) ||
          !compatibleMediaIdentity(sameId, current))) continue;
      const previous = originalOverlays.get(current.id);
      const keys = ["favorite", "position", "lastWatched", "watched", "customized"] as const;
      const updated = Object.fromEntries(keys.filter((key) => current[key] !== previous?.[key])
        .map((key) => [key, current[key]]));
      if (!Object.keys(updated).length) continue;
      const base = replacements.get(current.id) || current;
      saved.set(base.id, { ...base, ...saved.get(base.id), ...updated });
    }
    if (safeRange)
      await db.media
        .where("id")
        .between(prefix, prefix + "\uffff", true, true)
        .delete();
    else await db.media.bulkDelete(legacyIds);
    if (saved.size) await db.media.bulkPut([...saved.values()]);
    await db.catalog.bulkPut(prepared);
    await db.catalog.bulkDelete(
      previous.filter((id) => !retained.has(id)),
    );
    if (source) await db.sources.put({ ...source, catalogLayout: CATALOG_LAYOUT });
    else await db.sources.update(sourceId, { catalogLayout: CATALOG_LAYOUT });
  });
}

export async function trimCache(_maxMB: number) {
  // Imported catalogue records are authoritative data, not disposable artwork cache.
  // IndexedDB quota failures roll back replacement; only explicit user actions clear a catalogue.
  await db.epg
    .where("end")
    .below(Date.now() - 86400000)
    .delete();
}
