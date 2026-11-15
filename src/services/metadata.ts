import { exactMetadataMatch } from "./metadataMatching";
import type { Media, Settings, Source } from "../models";
import { episodes, xtream } from "../providers/XtreamProvider";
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
  return {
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
    ageRating: text(info.age_rating || info.mpaa_rating),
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
const catalogRequests = new Map<
  string,
  { expires: number; result: Promise<any[]> }
>();
export function providerCatalogue(bridge: Source, kind: "series" | "movie") {
  const key = bridge.id + ":" + kind;
  const cached = catalogRequests.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = xtream(bridge, kind === "series" ? "get_series" : "get_vod_streams")
    .then((rows) => {
      if (!Array.isArray(rows)) throw Error("Catálogo de metadados inválido");
      return rows.map((r) => ({
        name: r.name,
        year: r.year || r.releaseDate || r.releasedate,
        stream_id: r.stream_id,
        series_id: r.series_id,
        cover: r.cover || r.stream_icon || r.movie_image,
      }));
    });
  if (catalogRequests.size >= 8) catalogRequests.delete(catalogRequests.keys().next().value!);
  catalogRequests.set(key, { expires: Date.now() + 600000, result });
  result.catch(() => {
    if (catalogRequests.get(key)?.result === result) catalogRequests.delete(key);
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
export async function sourceMetadata(source: Source, item: Media) {
  const bridge = metadataSourceFor(source);
  if (
    !bridge ||
    (item.kind !== "movie" && item.kind !== "series")
  )
    return {};
  let externalId = item.externalId;
  let seriesCover: string | undefined;
  let directId = "";
  if (source.type === "m3u" && item.kind === "movie" && item.url)
    try {
      const u = new URL(item.url);
      if (u.origin === new URL(source.url).origin)
        directId =
          u.pathname.match(/\/movie\/[^/]+\/[^/]+\/(\d+)\.[a-z0-9]+$/i)?.[1] ||
          "";
    } catch {}
  if (directId) externalId = directId;
  if ((source.type === "m3u" && !directId) || item.episode) {
    const match = exactMetadataMatch(await providerCatalogue(bridge, item.kind), item);
    if (!match) throw Error("Sem correspondencia unica na fonte");
    if (item.kind === "series" && !item.episode &&
        typeof match.cover === "string" && /^https?:\/\//i.test(match.cover)) {
      seriesCover = match.cover;
    }
    externalId = String(
      item.kind === "series" ? match.series_id : match.stream_id,
    );
  }
  const data = await xtream(
    bridge,
    item.kind === "series" ? "get_series_info" : "get_vod_info",
    item.kind === "series" ? { series_id: externalId } : { vod_id: externalId },
  );
  if (
    directId &&
    data.movie_data?.name &&
    !exactMetadataMatch(
      [{ name: data.movie_data.name, year: data.info?.year }],
      item,
    )
  )
    throw Error("Metadados de outro titulo");
  let info = data.info || {};
  if (item.episode) {
    const rows = data.episodes?.[String(item.season)] || [];
    const matches = rows.filter(
      (r: any) => Number(r.episode_num) === item.episode,
    );
    if (matches.length !== 1) throw Error("Episodio ambiguo");
    info = matches[0].info || {};
  }
  const fields = providerMetadata(info);
  return {
    ...fields,
    ...(!fields.image && seriesCover ? { image: seriesCover } : {}),
    ...(item.kind === "series" && !item.episode ? { externalId } : {}),
    metadataSource: "provider" as const,
    metadataChecked: Date.now(),
  };
}
export async function sourceEpisodes(source: Source, item: Media) {
  const bridge = metadataSourceFor(source);
  if (!bridge) return [];
  const metadata =
    source.type === "m3u" ? await sourceMetadata(source, item) : {};
  return episodes(bridge, { ...item, ...metadata });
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
    `https://api.themoviedb.org/3/${type}/${id}?language=pt-BR&append_to_response=credits`,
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
  };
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
