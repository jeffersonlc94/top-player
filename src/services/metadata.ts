import { posterUrl, sharedPosterUrls, usablePoster } from "./artwork";
import { exactMetadataMatch, normalized } from "./metadataMatching";
import type { Media, Settings, Source } from "../models";
import { accountExpiration, episodeRows, xtream } from "../providers/XtreamProvider";
import { withRequestTimeout } from "../security/urls";
const text = (v: unknown) => (typeof v === "string" ? v : undefined);
const array = (v: unknown) =>
  Array.isArray(v)
    ? v.filter((x) => typeof x === "string")
    : typeof v === "string"
      ? v
          .split(/[,;]/)
          .map((x) => x.trim())
          .filter(Boolean)
      : undefined;
export function providerMetadata(info: any): Partial<Media> {
  const rating = Number(
    info.rating_5based ? Number(info.rating_5based) * 2 : info.rating,
  );
  const tmdbId = Number(info.tmdb_id || info.tmdb);
  return {
    providerTmdbId: Number.isSafeInteger(tmdbId) && tmdbId > 0 ? tmdbId : undefined,
    description: text(info.plot || info.description),
    trailer: /^https?:\/\//i.test(
      String(info.trailer || info.youtube_trailer || ""),
    )
      ? String(info.trailer || info.youtube_trailer)
      : undefined,
    image: text(info.cover || info.movie_image),
    banner: array(info.backdrop_path)?.[0] || text(info.backdrop_path),
    year: text(info.releasedate || info.releaseDate || info.year)?.slice(0, 4),
    genre: text(info.genre),
    cast: array(info.cast || info.actors),
    director: text(info.director),
    ageRating: text(info.age_rating || info.mpaa_rating || info.age || info.certification || info.classification),
    rating:
      Number.isFinite(rating) && rating > 0 && rating <= 10
        ? rating
        : undefined,
    duration:
      Number(info.duration_secs) > 0
        ? Number(info.duration_secs) * 1000
        : undefined,
  };
}
type VodKind = "series" | "movie";
type CatalogueEntry = {
  id: string;
  name: string;
  year?: string;
  covers: string[];
};

export function providerArtworkId(
  source: Source,
  item: Media,
): string | undefined {
  if (item.kind !== "series" && item.kind !== "movie") return;
  if (item.kind === "series" && item.episode) return;
  if (item.providerId && /^\d+$/.test(item.providerId)) return item.providerId;
  const seriesId =
    item.kind === "series" && item.classificationMeta?.["series-id"];
  if (seriesId && /^\d+$/.test(seriesId)) return seriesId;
  if (
    /^\d+$/.test(item.externalId) &&
    (source.type === "xtream" ||
      (item.kind === "series" && item.metadataSource === "provider"))
  )
    return item.externalId;
  if (item.kind !== "movie" || !item.url) return;
  try {
    const url = new URL(item.url);
    if (url.origin === new URL(source.url).origin)
      return url.pathname.match(
        /\/movie\/[^/]+\/[^/]+\/(\d+)(?:\.[a-z0-9]+)?$/i,
      )?.[1];
  } catch {}
}

export function indexProviderCatalogue(
  rows: any[],
  source: Source,
  kind: VodKind,
) {
  const byId = new Map<string, CatalogueEntry | null>();
  const byTitle = new Map<string, CatalogueEntry[]>();
  const entries: CatalogueEntry[] = [];
  for (const row of rows) {
    if (!row || typeof row.name !== "string") continue;
    const id = String(
      (kind === "series" ? row.series_id : row.stream_id) ?? "",
    );
    if (!/^\d+$/.test(id)) continue;
    const covers = [row.cover, row.stream_icon, row.movie_image, row.poster]
      .map((value) => posterUrl(value, source.url))
      .filter((value): value is string => !!value);
    const entry = {
      id,
      name: row.name,
      year: row.year || row.releaseDate || row.releasedate,
      covers,
    };
    entries.push(entry);
    byId.set(id, byId.has(id) ? null : entry);
    const title = normalized(entry.name);
    const matches = byTitle.get(title);
    if (matches) matches.push(entry);
    else byTitle.set(title, [entry]);
  }
  function* artwork() {
    for (const { name, covers } of entries)
      for (const image of covers) yield { title: name, kind, image };
  }
  const generic = sharedPosterUrls(artwork());
  return {
    generic,
    match(item: Media, id?: string) {
      if (item.kind !== kind) return;
      return id ? byId.get(id) || undefined :
        exactMetadataMatch(
          byTitle.get(normalized(item.series || item.title)) || [],
          item,
        );
    },
  };
}
export function catalogPoster(
  catalogue: ReturnType<typeof indexProviderCatalogue>,
  source: Source,
  item: Media,
  knownGeneric: ReadonlySet<string>,
) {
  const title = item.series || item.title;
  const usable = (url: string | undefined) =>
    usablePoster(url, title, catalogue.generic) &&
    usablePoster(url, title, knownGeneric);
  if (
    usablePoster(item.image, title, knownGeneric) &&
    usable(posterUrl(item.image, source.url))
  )
    return;
  return catalogue
    .match(item, providerArtworkId(source, item))
    ?.covers.find(usable);
}
const catalogRequests = new Map<
  string,
  {
    expires: number;
    result: Promise<ReturnType<typeof indexProviderCatalogue>>;
  }
>();
export function providerCatalogue(bridge: Source, kind: VodKind, signal?: AbortSignal) {
  const key = JSON.stringify([
    bridge.id,
    kind,
    bridge.url,
    bridge.username,
    bridge.password,
    bridge.updated,
  ]);
  const cached = catalogRequests.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = withRequestTimeout((requestSignal) => xtream(
    bridge,
    kind === "series" ? "get_series" : "get_vod_streams",
    {},
    requestSignal,
  ), signal, 15000).then((rows) => {
    if (!Array.isArray(rows)) throw Error("Catálogo de metadados inválido");
    return indexProviderCatalogue(rows, bridge, kind);
  });
  if (catalogRequests.size >= 8)
    catalogRequests.delete(catalogRequests.keys().next().value!);
  const entry = { expires: Infinity, result };
  catalogRequests.set(key, entry);
  result.catch(() => {
    entry.expires = signal?.aborted ? 0 : Date.now() + 60000;
  });
  return result;
}
export function metadataSourceFor(source: Source): Source | undefined {
  if (source.type === "xtream") return source;
  if (source.type !== "m3u") return;
  try {
    const url = new URL(source.url);
    if (!/\/get\.php$/i.test(url.pathname)) return;
    const username = source.username || url.searchParams.get("username");
    const password = source.password || url.searchParams.get("password");
    if (!username || !password) return;
    return { ...source, type: "xtream", username, password };
  } catch {}
}
export function supportsMetadata(source: Source) {
  return !!metadataSourceFor(source);
}
export async function sourceExpiration(source: Source) {
  const bridge = metadataSourceFor(source);
  if (!bridge) return;
  const { user_info: account } = await withRequestTimeout(
    (signal) => xtream(bridge, "", {}, signal), undefined, 8000,
  );
  if (![1, "1", true].includes(account?.auth)) throw Error("Problema de autorização");
  return accountExpiration(account.exp_date);
}
const detailRequests = new Map<string, Promise<any>>();
function providerDetails(source: Source, kind: VodKind, id: string, signal?: AbortSignal) {
  const key = JSON.stringify([source.id, source.url, source.updated, kind, id]);
  const pending = detailRequests.get(key);
  if (pending) return pending;
  const request = withRequestTimeout((requestSignal) => xtream(source, kind === "series" ? "get_series_info" : "get_vod_info",
    kind === "series" ? { series_id: id } : { vod_id: id }, requestSignal), signal);
  detailRequests.set(key, request);
  void request.finally(() => detailRequests.delete(key)).catch(() => {});
  return request;
}
export async function sourceMetadata(
  source: Source,
  item: Media,
  knownGeneric?: ReadonlySet<string>,
  signal?: AbortSignal,
  recoverArtwork = false,
): Promise<Partial<Media>> {
  const bridge = metadataSourceFor(source);
  if (!bridge || (item.kind !== "movie" && item.kind !== "series")) return {};
  const kind = item.kind;
  const directId = providerArtworkId(source, item);
  let catalogue = directId && (source.catalogRevision || usablePoster(item.image, item.title, knownGeneric)) ? undefined :
    await providerCatalogue(bridge, kind).catch(
    () => undefined,
  );
  signal?.throwIfAborted();
  const match = catalogue?.match(item, directId);
  const currentCover = usablePoster(item.image, item.title, knownGeneric) &&
    usablePoster(item.image, item.title, catalogue?.generic);
  const acceptCover = (...values: unknown[]) =>
    values
      .map((value) => posterUrl(value, source.url))
      .find(
        (url) =>
          usablePoster(url, item.series || item.title, catalogue?.generic) &&
          usablePoster(url, item.series || item.title, knownGeneric),
      );
  const catalogCover = !currentCover && !item.episode
    ? acceptCover(...(match?.covers || []))
    : undefined;
  const externalId = match?.id || directId;
  if (!externalId) throw Error("Sem correspondência única na fonte");
  const recoverCover = async () => {
    if (catalogCover || !recoverArtwork || currentCover || item.episode || catalogue)
      return catalogCover;
    catalogue = await providerCatalogue(bridge, kind).catch(() => undefined);
    signal?.throwIfAborted();
    return acceptCover(...(catalogue?.match(item, directId)?.covers || []));
  };
  let data;
  try {
    data = await providerDetails(bridge, kind, externalId, signal);
  } catch (error) {
    const image = await recoverCover();
    if (image) return { image };
    throw error;
  }
  const identity = kind === "movie" ? data?.movie_data?.name : data?.info?.name;
  const trustedId =
    directId && (source.type === "xtream" || item.providerId === directId || match?.id === directId);
  if (
    typeof identity === "string" &&
    item.episode === undefined &&
    !trustedId &&
    !exactMetadataMatch([{ name: identity, year: data.info?.year }], item)
  ) {
    const image = await recoverCover();
    if (image) return { image };
    throw Error("Metadados de outro título");
  }
  let info = data?.info || {};
  if (item.episode) {
    const rows = data?.episodes?.[String(item.season)] || [];
    const matches = rows.filter(
      (r: any) => Number(r.episode_num) === item.episode,
    );
    if (matches.length !== 1) throw Error("Episódio ambíguo");
    info = matches[0].info || {};
  }
  return {
    ...providerMetadata(info),
    ...(item.episode ? { providerTmdbId: undefined } : {}),
    image: currentCover ? undefined :
      acceptCover(
        info.cover,
        info.cover_big,
        info.movie_image,
        info.stream_icon,
        info.poster,
        data?.movie_data?.stream_icon,
        data?.movie_data?.movie_image,
        data?.movie_data?.cover,
      ) || await recoverCover(),
    ...(!item.episode ? { providerId: externalId } : {}),
    metadataSource: "provider" as const,
    metadataChecked: Date.now(),
  };
}
export async function sourceEpisodes(source: Source, item: Media, signal?: AbortSignal) {
  if (item.kind !== "series" || item.episode) return [];
  const bridge = metadataSourceFor(source);
  if (!bridge) return [];
  const id =
    providerArtworkId(source, item) ||
    (source.type === "xtream" ? item.externalId :
      (await providerCatalogue(bridge, "series")).match(item)?.id);
  if (!id) return [];
  signal?.throwIfAborted();
  const data = await providerDetails(bridge, "series", id, signal);
  return episodeRows(bridge, { ...item, externalId: id }, data || {});
}
export async function refreshedEpisode(source: Source, episode: Media, parent?: Media) {
  if (!episode.episode || !parent || !supportsMetadata(source)) return;
  const rows = await sourceEpisodes(source, parent);
  const matches = rows.filter((row) => row.season === episode.season && row.episode === episode.episode);
  if (matches.length === 1) return matches[0].url;
}

export function repairEpisodeUrl(source: Source, item: Media, value: string) {
  if (!item.episode || item.classification !== "xtream-endpoint" || source.type !== "m3u")
    return value;
  const playlist = new URL(source.url);
  const episode = new URL(value);
  const prefix = playlist.pathname + "/series/";
  if (episode.origin !== playlist.origin || !/\/get\.php$/i.test(playlist.pathname) ||
      !episode.pathname.startsWith(prefix)) return value;
  episode.pathname = playlist.pathname.slice(0, -"get.php".length) +
    "series/" + episode.pathname.slice(prefix.length);
  return episode.href;
}
export async function searchMetadata(
  item: Pick<Media, "kind" | "title" | "series">,
  settings: Settings,
  signal = AbortSignal.timeout(12000),
) {
  if (!settings.tmdbEnabled || !settings.tmdbToken)
    throw Error("Ative o TMDB e configure seu token na aba TMDB.");
  const type: "tv" | "movie" = item.kind === "series" ? "tv" : "movie";
  const title =
    item.series || item.title.replace(/\s*\((19|20)\d{2}\)\s*/g, " ").trim();
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`);
  url.search = new URLSearchParams({
    query: title,
    language: "pt-BR",
    include_adult: "false",
  }).toString();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${settings.tmdbToken.trim()}` },
    signal,
  });
  if (response.status === 401 || response.status === 403)
    throw Error(`O TMDB recusou o token (HTTP ${response.status}).`);
  if (!response.ok)
    throw Error(`O TMDB respondeu com HTTP ${response.status}.`);
  const data = await response.json();
  const results: Record<string, unknown>[] = Array.isArray(data.results)
    ? data.results
    : [];
  return results.slice(0, 8).map((r) => ({
    id: Number(r.id),
    type,
    title: String(r.title || r.name || ""),
    originalTitle: String(r.original_title || r.original_name || ""),
    year: String(r.release_date || r.first_air_date || "").slice(0, 4),
    image: r.poster_path
      ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
      : undefined,
  }));
}
export async function tmdbDetails(
  id: number,
  type: "movie" | "tv",
  settings: Settings,
  signal = AbortSignal.timeout(12000),
): Promise<NonNullable<Media["tmdb"]>> {
  if (!Number.isSafeInteger(id) || id < 1) throw Error();
  const response = await fetch(
    `https://api.themoviedb.org/3/${type}/${id}?language=pt-BR&append_to_response=credits,${type === "movie" ? "release_dates" : "content_ratings"}`,
    {
      headers: { Authorization: `Bearer ${settings.tmdbToken.trim()}` },
      signal,
    },
  );
  if (!response.ok) throw Error("Metadados indisponíveis");
  const r = await response.json();
  return {
    id,
    description: r.overview || undefined,
    image: r.poster_path
      ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
      : undefined,
    banner: r.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
      : undefined,
    year: String(r.release_date || r.first_air_date || "").slice(0, 4),
    genre: (r.genres || []).map((g: any) => g.name).join(", "),
    cast: (r.credits?.cast || []).slice(0, 8).map((p: any) => String(p.name)),
    director: r.credits?.crew?.find((p: any) => p.job === "Director")?.name,
    rating: Number(r.vote_count) > 0 ? Number(r.vote_average) : undefined,
    // "" registra que o TMDB foi consultado e não tem classificação.
    ageRating: tmdbCertification(r, type) || "",
    ageRatingVersion: TMDB_AGE_RATING_VERSION,
  };
}

export const TMDB_AGE_RATING_VERSION = 2;

/** Classificação do Brasil; na falta dela, a dos EUA (convertida na exibição). */
function tmdbCertification(r: any, type: "movie" | "tv") {
  const list = type === "movie" ? r.release_dates?.results : r.content_ratings?.results;
  const results: any[] = Array.isArray(list) ? list : [];
  const certification = (country: string) => {
    const entry = results.find((e) => e?.iso_3166_1 === country);
    if (!entry) return;
    if (type === "tv") return text(entry.rating)?.trim() || undefined;
    const dates: any[] = Array.isArray(entry.release_dates) ? entry.release_dates : [];
    return dates.map((d) => text(d?.certification)?.trim()).find(Boolean);
  };
  return certification("BR") || certification("US");
}

export async function tmdbSeasonImages(
  id: number,
  season: number,
  token: string,
  signal: AbortSignal,
) {
  const response = await fetch(
    `https://api.themoviedb.org/3/tv/${id}/season/${season}?language=pt-BR`,
    { headers: { Authorization: `Bearer ${token.trim()}` }, signal },
  );
  if (!response.ok) throw Error("Miniaturas indisponíveis");
  const data = await response.json();
  const images = new Map<number, string>();
  for (const episode of Array.isArray(data.episodes) ? data.episodes : []) {
    if (Number.isInteger(episode.episode_number) &&
        typeof episode.still_path === "string" &&
        /^\/[\w.-]+$/.test(episode.still_path)) {
      images.set(episode.episode_number, `https://image.tmdb.org/t/p/w300${episode.still_path}`);
    }
  }
  return images;
}
