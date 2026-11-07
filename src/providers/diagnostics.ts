import type { ImportReport, Kind, Media, Source } from "../models";
export const contentCounts = (items: Media[]) => {
  const counts: ImportReport["counts"] = {
    live: 0,
    movie: 0,
    series: 0,
    episodes: 0,
    unknown: 0,
  };
  for (const m of items) {
    if (m.kind === "series" && m.episode) counts.episodes++;
    else counts[m.kind]++;
  }
  return counts;
};
export function importReport(
  source: Source,
  items: Media[],
  input: number,
  invalid = 0,
  duplicates = 0,
  warnings: string[] = [],
): ImportReport {
  const categories: Record<Kind, Set<string>> = {
    live: new Set(),
    movie: new Set(),
    series: new Set(),
    unknown: new Set(),
  };
  for (const m of items) categories[m.kind].add(m.categoryKey || m.category);
  const safe = (s: string) =>
    s.replace(/https?:\/\/\S+/gi, "[link]").slice(0, 120);
  return {
    version: 2,
    protocol: source.type,
    input,
    invalid,
    duplicates,
    counts: contentCounts(items),
    categories: Object.fromEntries(
      Object.entries(categories).map(([k, v]) => [k, v.size]),
    ) as Record<Kind, number>,
    unknown: items
      .filter((m) => m.kind === "unknown")
      .slice(0, 20)
      .map((m) => ({
        title: safe(m.title),
        reason: m.classification || "insufficient-metadata",
      })),
    warnings: warnings.slice(0, 20),
  };
}
