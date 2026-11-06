import type { Kind, Media, Source } from "./index";
export function liveCategory(category: string) {
  return /^(?:24\s*(?:h(?:oras?|s)?|\/\s*7)\b|canais?\b)/i.test(
    category.trim(),
  );
}
export function episodeNumbers(title: string) {
  const match = title.match(
    /^(.*?)\s+(?:S(\d+)\s*E(?:P)?(\d+)|T(\d+)\s*E(?:P)?(\d+)|(\d{1,2})x(\d{1,3}))/i,
  );
  if (!match) return;
  return {
    series: match[1].trim(),
    season: Number(match[2] || match[4] || match[6]),
    episode: Number(match[3] || match[5] || match[7]),
  };
}
export function classify(
  title: string,
  category: string,
  url: string | undefined,
  fallback: Kind = "live",
): Kind {
  let path = "";
  try {
    path = new URL(url || "").pathname.toLowerCase();
  } catch {}
  if (/\/live\//.test(path)) return "live";
  if (liveCategory(category)) return "live";
  if (/\/movie\//.test(path)) return "movie";
  if (/\/series\//.test(path) || episodeNumbers(title)) return "series";
  if (/^(?:filmes?|movies?|vod)\s*[:|/\-]/i.test(category)) return "movie";
  if (/\.(ts|m3u8|mpd)$/i.test(path) && fallback === "live") return "live";
  if (/\.(mp4|mkv|avi|mov|m4v|webm)$/i.test(path)) return "movie";
  if (/s[eé]ries?|novelas?|doramas?|animes?/i.test(category)) return "series";
  if (/filme|movie|vod/i.test(category)) return "movie";
  return fallback;
}
export function normalizeMedia(item: Media, source?: Source) {
  if (liveCategory(item.category))
    return item.kind === "live" && !item.episode && !item.series
      ? item
      : {
          ...item,
          kind: "live" as const,
          series: undefined,
          season: undefined,
          episode: undefined,
        };
  if (source?.type !== "m3u" || !item.url) return item;
  const parsed = episodeNumbers(item.title);
  const kind = classify(item.title, item.category, item.url, source.kind);
  if (kind === item.kind && !parsed) return item;
  return { ...item, kind, ...parsed };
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
