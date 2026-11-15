export interface Track {
  type: "AUDIO" | "TEXT";
  index: number;
  language: string;
  label: string;
  codec?: string;
  channels?: number;
  sampleRate?: number;
  pid?: string;
  languageOrigin?: "file";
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
  if (/^brazilian\s*[-–]\s*(?:por|pt)$/i.test(raw.trim())) return "pt-BR";
  const names: Record<string, string> = {
    english: "en",
    ingles: "en",
    inglês: "en",
    português: "pt",
    portuguese: "pt",
    portugues: "pt",
    espanhol: "es",
    spanish: "es",
    "português (brasil)": "pt-BR",
    "portuguese (brazil)": "pt-BR",
    "brazilian portuguese": "pt-BR",
    "português (portugal)": "pt-PT",
    french: "fr",
    german: "de",
    japanese: "ja",
  };
  const s = (names[raw.trim().toLowerCase()] || raw).trim().replace(/_/g, "-");
  if (!s || ["und", "unknown", "zxx"].includes(s.toLowerCase())) return "";
  const code = aliases[s.toLowerCase()] || s;
  if (/^q[a-t][a-z]$/i.test(code)) return "";
  return /^[a-z]{2,3}(?:-[a-z]{2}|-[a-z]{4})?$/i.test(code) ? code : "";
}
export function trackLanguage(track: any, fields: Record<string, any>) {
  return [
    track.language, fields.language, fields.track_lang, fields.lang,
    fields.language_code, fields.iso639_2, fields.iso639, fields.tags?.language,
    track.label, fields.title, fields.tags?.title,
  ].map(languageCode).find((code) => !!languageName(code)) || "";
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
    return (() => {
      const result = new (Intl as any).DisplayNames(["pt-BR"], {
        type: "language",
      }).of(code);
      return result && result.toLowerCase() !== code.toLowerCase()
        ? result
        : "";
    })();
  } catch {
    return "";
  }
}
export function normalizeTracks(rows: any[]): Track[] {
  return rows
    .map((t) => ({
      ...t,
      type:
        { SOUND: "AUDIO", SUBTITLE: "TEXT" }[String(t.type).toUpperCase()] ||
        String(t.type).toUpperCase(),
    }))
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
      const fields = Object.fromEntries(
        Object.entries(extra || {}).map(([key, value]) => [
          key.toLowerCase(),
          value,
        ]),
      );
      const language = trackLanguage(t, fields);
      return {
        type: t.type,
        index: Number(t.index),
        active: t.active === true,
        language,
        label:
          languageName(language) ||
          `Idioma não identificado · ${t.type === "AUDIO" ? "áudio" : "legenda"} ${Number(t.index) + 1}`,
        codec: typeof fields.fourcc === "string" ? fields.fourcc : undefined,
        channels: Number(fields.channels) || undefined,
        sampleRate: Number(fields.sample_rate) || undefined,
        pid: typeof fields.pid === "string" ? fields.pid : undefined,
      };
    })
    .filter((t) => Number.isInteger(t.index) && t.index >= 0);
}
export function preferredTrack(
  tracks: Track[],
  type: Track["type"],
  language: string,
  savedIndex?: number,
) {
  const wanted = languageCode(language).toLowerCase();
  const rows = tracks.filter((t) => t.type === type);
  const saved = rows.find((t) => t.index === savedIndex);
  if (
    saved &&
    (!wanted ||
      !saved.language ||
      saved.language.toLowerCase() === wanted ||
      (saved.language.toLowerCase().split("-")[0] === wanted.split("-")[0] &&
        (!saved.language.includes("-") || !wanted.includes("-"))))
  )
    return saved;
  if (!wanted) return;
  return (
    rows.find((t) => t.language.toLowerCase() === wanted) ||
    rows.find((t) => t.language.toLowerCase() === wanted.split("-")[0])
  );
}
