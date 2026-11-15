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
export function exactMetadataMatch<
  T extends { name?: string; title?: string; year?: unknown },
>(rows: T[], item: Media): T | undefined {
  const title = item.series || item.title;
  const wanted = normalized(title);
  const year = item.year || title.match(/\(((?:19|20)\d{2})\)\s*$/)?.[1];
  const rowYear = (row: T) =>
    String(row.year || "").match(/^(?:19|20)\d{2}/)?.[0] ||
    String(row.name || row.title || "").match(/\(((?:19|20)\d{2})\)\s*$/)?.[1];
  const candidates = rows.filter(
    (r) =>
      normalized(String(r.name || r.title || "")) === wanted &&
      (!year || !rowYear(r) || rowYear(r) === year),
  );
  const dated = year ? candidates.filter((row) => rowYear(row) === year) : [];
  const eligible = dated.length ? dated : candidates;
  if (eligible.length <= 1) return eligible[0];

  // The provider may list distinct records whose names collapse after normalization.
  const explicitYear = /\((?:19|20)\d{2}\)\s*$/;
  const fullTitle = (value: string) =>
    value
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
  const literal = eligible.filter(
    (row) => fullTitle(row.name || row.title || "") === fullTitle(title),
  );
  if (literal.length !== 1) return;
  if (explicitYear.test(title) || eligible.every(
    (row) => row === literal[0] || explicitYear.test(row.name || row.title || ""),
  )) return literal[0];
}

export function matchTmdbTitle<
  T extends { title: string; originalTitle: string; year: string },
>(rows: T[], item: Media): T | undefined {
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
