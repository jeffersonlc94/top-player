export type AgeRating = "L" | "10" | "12" | "14" | "16" | "18";

const LABELS: Record<string, AgeRating> = {
  L: "L", LIVRE: "L", AL: "L", ER: "L",
  G: "L", "TV-Y": "L", "TV-G": "L", U: "L",
  PG: "10", "TV-Y7": "10", "TV-Y7-FV": "10", "TV-PG": "10",
  "PG-13": "12",
  "TV-14": "14",
  R: "16",
  "NC-17": "18", "TV-MA": "18", X: "18", R18: "18",
};

/** Converte classificações (DJCTQ, MPAA, TV Parental Guidelines) para a escala brasileira. */
export function brazilianAgeRating(value?: string): AgeRating | undefined {
  const raw = value?.trim().toUpperCase().replace(/\s+/g, "");
  if (!raw) return;
  const label = LABELS[raw];
  if (label) return label;
  const age = raw.match(/^(?:A|\+)?(\d{1,2})(?:\+|ANOS)?$/);
  if (!age) return;
  const n = Number(age[1]);
  if (n <= 0) return "L";
  if (n <= 10) return "10";
  if (n <= 12) return "12";
  if (n <= 14) return "14";
  if (n <= 16) return "16";
  return "18";
}
