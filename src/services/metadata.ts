import type { Media, Settings, Source } from "../models";
import { xtream } from "../providers/XtreamProvider";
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
    image: text(info.movie_image || info.cover),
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
export async function sourceMetadata(source: Source, item: Media) {
  if (source.type !== "xtream") return {};
  const data = await xtream(
    source,
    item.kind === "series" ? "get_series_info" : "get_vod_info",
    item.kind === "series"
      ? { series_id: item.externalId }
      : { vod_id: item.externalId },
  );
  return providerMetadata(data.info || {});
}
export async function searchMetadata(item: Media, settings: Settings) {
  if (!settings.tmdbEnabled || !settings.tmdbToken)
    throw Error("Ative o TMDB e configure seu token em Sobre.");
  const type = item.kind === "series" ? "tv" : "movie";
  const title =
    item.series || item.title.replace(/\s*\((19|20)\d{2}\)\s*/g, " ").trim();
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`);
  url.search = new URLSearchParams({
    query: title,
    language: "pt-BR",
    include_adult: "false",
  }).toString();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${settings.tmdbToken}` },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Não foi possível consultar o TMDB.");
  const data = await response.json();
  return (data.results || [])
    .slice(0, 8)
    .map((r: any) => ({
      id: Number(r.id),
      type,
      title: String(r.title || r.name || ""),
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
): Promise<Partial<Media>> {
  if (!Number.isSafeInteger(id) || id < 1) throw Error();
  const response = await fetch(
    `https://api.themoviedb.org/3/${type}/${id}?language=pt-BR&append_to_response=credits`,
    {
      headers: { Authorization: `Bearer ${settings.tmdbToken}` },
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!response.ok) throw Error("Metadados indisponíveis");
  const r = await response.json();
  return {
    description: r.overview || undefined,
    image: r.poster_path
      ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
      : undefined,
    banner: r.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}`
      : undefined,
    year: String(r.release_date || r.first_air_date || "").slice(0, 4),
    genre: (r.genres || []).map((g: any) => g.name).join(", "),
    duration: r.runtime ? Number(r.runtime) * 60000 : undefined,
    cast: (r.credits?.cast || []).slice(0, 8).map((p: any) => String(p.name)),
    director: r.credits?.crew?.find((p: any) => p.job === "Director")?.name,
    rating: Number(r.vote_count) > 0 ? Number(r.vote_average) : undefined,
  };
}
