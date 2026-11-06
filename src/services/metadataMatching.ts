import type { Media } from "../models";
export const normalized = (title: string) =>
  title
    .normalize("NFKC")
    .toLocaleLowerCase("pt-BR")
    .replace(/\b(?:s\d+e\d+|fhd|uhd|hd|sd|4k|1080p|720p)\b/gi, "")
    .replace(/\((?:19|20)\d{2}\)/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function exactMetadataMatch(rows: any[], item: Media) {
  const wanted = normalized(item.series || item.title);
  const candidates = rows.filter(
    (r) =>
      normalized(String(r.name || r.title || "")) === wanted &&
      (!item.year || !r.year || String(r.year) === item.year),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}
