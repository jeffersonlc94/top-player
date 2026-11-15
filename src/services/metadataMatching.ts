import type { Media } from "../models";
export const normalized = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\b(?:s\d+e\d+|fhd|uhd|hd|sd|4k|1080p|720p)\b/gi, "")
    .replace(/\((?:19|20)\d{2}\)/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function exactMetadataMatch(rows: any[], item: Media) {
  const title = item.series || item.title;
  const wanted = normalized(title);
  const year = item.year || title.match(/\(((?:19|20)\d{2})\)\s*$/)?.[1];
  const rowYear = (row: any) => String(row.year || "").match(/^(?:19|20)\d{2}/)?.[0] ||
    String(row.name || row.title || "").match(/\(((?:19|20)\d{2})\)\s*$/)?.[1];
  const candidates = rows.filter(
    (r) =>
      normalized(String(r.name || r.title || "")) === wanted &&
      (!year || !rowYear(r) || rowYear(r) === year),
  );
  if (year) {
    const dated = candidates.filter((row) => rowYear(row) === year);
    if (dated.length) return dated.length === 1 ? dated[0] : undefined;
  }
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function matchTmdbTitle<T extends { title: string; originalTitle: string; year: string }>(
  rows: T[],
  item: Media,
): T | undefined {
  const title = item.series || item.title;
  const wanted = normalized(title);
  const year = item.year || title.match(/\(((?:19|20)\d{2})\)\s*$/)?.[1];
  if (!wanted) return;
  const matches = rows.filter((row) =>
    [row.title, row.originalTitle].some((name) => normalized(name) === wanted),
  );
  const candidates = year
    ? matches.filter((row) => row.year === year)
    : matches;
  return candidates.length === 1 ? candidates[0] : undefined;
}
