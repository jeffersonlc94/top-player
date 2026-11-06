export interface Track {
  type: "AUDIO" | "TEXT";
  index: number;
  language: string;
  label: string;
  codec?: string;
  active?: boolean;
}
const aliases: Record<string, string> = {
  por: "pt",
  pob: "pt-BR",
  pb: "pt-BR",
  pt_br: "pt-BR",
  pt_pt: "pt-PT",
  eng: "en",
  spa: "es",
  fre: "fr",
  fra: "fr",
  ger: "de",
  deu: "de",
  ita: "it",
  jpn: "ja",
  kor: "ko",
  chi: "zh",
  zho: "zh",
  rus: "ru",
  ara: "ar",
  dut: "nl",
  nld: "nl",
};
export function languageCode(raw: unknown) {
  if (typeof raw !== "string") return "";
  const s = raw.trim().replace(/_/g, "-");
  if (!s || ["und", "unknown", "zxx"].includes(s.toLowerCase())) return "";
  const code = aliases[s.toLowerCase()] || s;
  return /^[a-z]{2,3}(?:-[a-z]{2}|-[a-z]{4})?$/i.test(code) ? code : "";
}
export function languageName(raw: unknown) {
  const code = languageCode(raw);
  if (!code) return "";
  const names: Record<string, string> = {
    "pt-BR": "Português (Brasil)",
    "pt-PT": "Português (Portugal)",
    pt: "Português",
    en: "Inglês",
    es: "Espanhol",
    fr: "Francês",
    de: "Alemão",
    it: "Italiano",
    ja: "Japonês",
    ko: "Coreano",
    zh: "Chinês",
    ru: "Russo",
    ar: "Árabe",
  };
  const known = Object.keys(names).find(
    (k) => k.toLowerCase() === code.toLowerCase(),
  );
  if (known) return names[known];
  try {
    return (
      new (Intl as any).DisplayNames(["pt-BR"], { type: "language" }).of(
        code,
      ) || code
    );
  } catch {
    return code;
  }
}
export function normalizeTracks(rows: any[]): Track[] {
  return rows
    .filter((t) => t.type === "AUDIO" || t.type === "TEXT")
    .map((t) => {
      let extra: any = {};
      try {
        extra =
          typeof t.extra_info === "string"
            ? JSON.parse(t.extra_info)
            : t.extra_info || {};
      } catch {
        if (typeof t.extra_info === "string")
          for (const pair of t.extra_info.split(/[;,]/)) {
            const match = pair.match(
              /^\s*([\w]+)\s*[:=]\s*["']?([^"']+?)["']?\s*$/,
            );
            if (match) extra[match[1]] = match[2];
          }
      }
      const language = languageCode(
        t.language ||
          extra.language ||
          extra.Language ||
          extra.track_lang ||
          extra.Track_Lang ||
          extra.lang ||
          extra.iso639_2,
      );
      return {
        type: t.type,
        index: Number(t.index),
        active: t.active === true,
        language,
        label:
          languageName(language) ||
          String(t.label || "").slice(0, 80) ||
          (t.type === "AUDIO" ? "Áudio" : "Legenda") +
            " " +
            (Number(t.index) + 1),
        codec: typeof extra.fourCC === "string" ? extra.fourCC : undefined,
      };
    })
    .filter((t) => Number.isInteger(t.index) && t.index >= 0);
}
export function preferredTrack(
  tracks: Track[],
  type: Track["type"],
  language: string,
) {
  const wanted = languageCode(language).toLowerCase();
  if (!wanted) return;
  const rows = tracks.filter((t) => t.type === type);
  return (
    rows.find((t) => t.language.toLowerCase() === wanted) ||
    rows.find((t) => t.language.toLowerCase() === wanted.split("-")[0])
  );
}
