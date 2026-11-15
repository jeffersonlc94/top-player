import type { Kind, Media, Source } from "./index";
export const CLASSIFICATION_VERSION = 3;
function routeKind(path: string) {
  return path.match(/\/(live|movie|series)\/[^/]+\/[^/]+\/[^/]+$/)?.[1] as
    "live" | "movie" | "series" | undefined;
}
export function streamRouteKind(url?: string): "live" | "movie" | "series" | undefined {
  if (!url) return;
  try {
    return routeKind(new URL(url).pathname.toLowerCase());
  } catch {}
}
export function categoryKey(sourceId: string, kind: Kind, id: string) {
  return JSON.stringify([sourceId, kind, id]);
}
export function liveCategory(category: string) {
  return /^(?:24\s*(?:h(?:oras?|s)?|\/\s*7)\b|canais?\b)/i.test(
    category.trim(),
  );
}
export function episodeNumbers(title: string) {
  const match = title.match(
    /^(.*?)\s+(?:S(\d+)\s*E(?:P)?(\d+)|T(\d+)\s*E(?:P)?(\d+)|(\d{1,2})x(\d{1,3}))(?![a-z\d])/i,
  );
  if (!match) return;
  return {
    series: match[1].trim(),
    season: Number(match[2] || match[4] || match[6]),
    episode: Number(match[3] || match[5] || match[7]),
  };
}
export function identifyContent(
  title: string,
  category: string,
  url: string | undefined,
  meta: Record<string, string> = {},
): { kind: Kind; reason: string } {
  let path = "",
    query: URLSearchParams | undefined;
  try {
    const u = new URL(url || "");
    path = u.pathname.toLowerCase();
    query = u.searchParams;
  } catch {}
  const result = (kind: Kind, reason: string) => ({ kind, reason });
  const pathType = routeKind(path);
  const type = (
    meta["stream-type"] ||
    meta["content-type"] ||
    meta["media-type"] ||
    meta["tvg-type"] ||
    meta.type ||
    query?.get("stream_type") ||
    ""
  )
    .trim()
    .toLowerCase();
  const explicit: Record<string, Kind> = {
    live: "live",
    channel: "live",
    tv: "live",
    movie: "movie",
    film: "movie",
    series: "series",
    episode: "series",
    tvshow: "series",
  };
  const declared = explicit[type];
  const episodeEvidence = !!(
    meta["series-id"] || meta["series-name"] || meta["tvg-series"] ||
    episodeNumbers(title) || (meta["season-number"] && meta["episode-number"])
  );
  if (pathType && declared && pathType !== declared)
    return result("unknown", "conflicting-route-and-type");
  if ((pathType === "movie" || declared === "movie") && episodeEvidence)
    return result("unknown", "movie-with-episode-evidence");
  if (pathType) return result(pathType, "path");
  if (declared) return result(declared, "metadata");
  if (/^\/live\/[^/]+\.(?:ts|m3u8|mpd)$/.test(path))
    return result("live", "path");
  // Older Xtream live URLs omit /live/ but retain the authenticated numeric TS/HLS route.
  const legacyLive = /^\/[^/]+\/[^/]+\/\d+(?:\.(?:ts|m3u8))?$/.test(path);
  if (legacyLive) return result("live", "legacy-live-path");
  // An explicit continuous channel group takes precedence over episode-like programme titles.
  if (liveCategory(category)) return result("live", "continuous-channel");
  if (episodeEvidence)
    return result("series", "episode-metadata");
  const finiteFile = /\.(mp4|mkv|avi|mov|m4v|webm)$/i.test(path);
  const movieGroup = /^(?:filmes?|movies?|vod)(?:\b|\s*[:|/\-])/i.test(
    category,
  );
  const seriesGroup =
    /^(?:s[eé]ries?|novelas?|doramas?|tv\s*shows?)(?:\b|\s*[:|/\-])/i.test(
      category,
    );
  const duration = Number(meta.duration || meta["extinf-duration"]);
  if (seriesGroup && (finiteFile || duration > 0))
    return result("series", "group-and-video");
  if (movieGroup && (finiteFile || duration > 0))
    return result("movie", "group-and-video");
  if (
    seriesGroup ||
    /\b(?:animes?|netflix|disney\+?|prime\s*video|hbo)\b/i.test(category)
  )
    return result("unknown", "ambiguous-group");
  if (finiteFile) return result("unknown", "video-without-content-type");
  const channelIdentity =
    !!meta["tvg-id"] ||
    /^(?:tv\b|not[ií]cias\b|esportes\b|globo\b|premiere\b|record\b|sbt\b|canais?\b)/i.test(
      category,
    );
  const transport = /\.(?:ts|m3u8|mpd)$/i.test(path);
  if (channelIdentity && transport) return result("live", "channel-and-stream");
  return result("unknown", "insufficient-metadata");
}
// Compatibility for direct links. M3U import never uses a source-wide fallback.
export function classify(
  title: string,
  category: string,
  url: string | undefined,
  fallback: Kind = "unknown",
): Kind {
  const result = identifyContent(title, category, url);
  if (result.kind !== "unknown") return result.kind;
  if (
    fallback !== "unknown" &&
    /\.(?:mp4|mkv|avi|mov|m4v|webm)(?:[?#]|$)/i.test(url || "")
  )
    return "movie";
  if (fallback === "live" && /\.(?:ts|m3u8|mpd)(?:[?#]|$)/i.test(url || ""))
    return "live";
  return "unknown";
}
export function normalizeMedia(item: Media, source?: Source): Media {
  if (
    item.classificationVersion === CLASSIFICATION_VERSION || item.customized
  )
    return item;
  if (source?.type === "xtream") {
    const route = streamRouteKind(item.url);
    if (route && item.kind !== "unknown" && route !== item.kind)
      return {
        ...item,
        kind: "unknown",
        classification: "conflicting-xtream-route",
        classificationVersion: CLASSIFICATION_VERSION,
        categoryKey: categoryKey(item.sourceId, "unknown", item.categoryId || item.category),
      };
    return item;
  }
  if (source?.type !== "m3u" && !liveCategory(item.category)) return item;
  if (!item.url)
    return liveCategory(item.category)
      ? {
          ...item,
          kind: "unknown",
          classification: "obsolete-series-root",
          classificationVersion: CLASSIFICATION_VERSION,
          series: undefined,
          seriesId: undefined,
          season: undefined,
          episode: undefined,
        }
      : item;
  const identified = identifyContent(
    item.title,
    item.category,
    item.url,
    { "tvg-id": item.tvgId || "", ...item.classificationMeta },
  );
  const parsed =
    identified.kind === "series" ? episodeNumbers(item.title) : undefined;
  return {
    ...item,
    kind: identified.kind,
    classification: identified.reason,
    classificationVersion: CLASSIFICATION_VERSION,
    ...parsed,
    ...(identified.kind !== "series"
      ? {
          series: undefined,
          seriesId: undefined,
          season: undefined,
          episode: undefined,
        }
      : {}),
    categoryKey: categoryKey(
      item.sourceId,
      identified.kind,
      item.categoryId || item.category,
    ),
  };
}
export function categoriesFor(items: Media[], kind: Kind) {
  const counts = new Map<string, number>();
  for (const m of items) {
    if (m.kind !== kind || (kind === "series" && m.episode)) continue;
    counts.set(m.category, (counts.get(m.category) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], "pt-BR"),
  );
}
