import { languageCode, languageName, type Track } from "./tracks";
export interface FileTrack {
  type: "AUDIO" | "TEXT";
  codec?: string;
  channels?: number;
  sampleRate?: number;
  id?: string;
  language: string;
}
export interface FileProbe {
  duration: number;
  format: string;
  tracks: FileTrack[];
}
export interface TrackBinding {
  type: "AUDIO" | "TEXT";
  index: number;
  language: string;
  method: "unique-assignment" | "language-consensus";
}
export function fileLanguage(language: unknown, title: unknown) {
  const explicit = languageCode(language);
  const clean =
    typeof title === "string"
      ? title
          .trim()
          .replace(
            /(?:[ _-]+|\s*\()(?:forced|full|sdh|cc|stereo|5\.1|2\.0)\)?$/gi,
            "",
          )
          .trim()
      : "";
  const named = languageCode(clean);
  const a = languageName(explicit) ? explicit : "",
    b = languageName(named) ? named : "";
  if (a && b && a.split("-")[0] !== b.split("-")[0]) return "";
  if (
    a &&
    b &&
    a.includes("-") &&
    b.includes("-") &&
    a.toLowerCase() !== b.toLowerCase()
  )
    return "";
  return a ? (b.includes("-") ? b : a) : b;
}
function codec(value?: string) {
  const c = (value || "").toLowerCase().replace(/^(audio|video)\//, "");
  if (["", "mpeg", "text/plain", "text", "unknown"].includes(c)) return "";
  return (
    (
      {
        mp4a: "aac",
        "mp4a.40.2": "aac",
        aacl: "aac",
        aach: "aac",
        aacp: "aac",
        "ac-3": "ac3",
        "ec-3": "eac3",
        srt: "subrip",
        sami: "sami",
      } as Record<string, string>
    )[c] || c
  );
}
function pid(value?: string) {
  try {
    return value ? BigInt(value).toString() : "";
  } catch {
    return "";
  }
}
function compatible(n: Track, p: FileTrack, format: string) {
  if (n.language && p.language) {
    const a = n.language.toLowerCase(),
      b = p.language.toLowerCase();
    if (
      a.split("-")[0] !== b.split("-")[0] ||
      (a.includes("-") && b.includes("-") && a !== b)
    )
      return false;
  }
  const a = codec(n.codec),
    b = codec(p.codec);
  if (a && b && a !== b) return false;
  if (n.channels && p.channels && n.channels !== p.channels) return false;
  if (n.sampleRate && p.sampleRate && n.sampleRate !== p.sampleRate)
    return false;
  if (format.includes("mpegts") && n.pid && p.id && pid(n.pid) !== pid(p.id))
    return false;
  return true;
}
/** Check all possible complete assignments; no positional association is used. */
export function matchFileTracks(
  native: Track[],
  file: FileProbe,
  duration: number,
): TrackBinding[] {
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(file.duration) ||
    Math.abs(file.duration - duration) > 1500
  )
    return [];
  const result: TrackBinding[] = [];
  for (const type of ["AUDIO", "TEXT"] as const) {
    const ns = native.filter((t) => t.type === type),
      ps = file.tracks.filter((t) => t.type === type);
    if (
      !ns.length ||
      ns.length !== ps.length ||
      ns.length > 24 ||
      new Set(ns.map((t) => t.index)).size !== ns.length
    )
      continue;
    const edges = ns.map((n) =>
      ps
        .map((p, j) => (compatible(n, p, file.format) ? j : -1))
        .filter((j) => j >= 0),
    );
    const possible = (fixedN: number, fixedP: number) => {
      const owner = new Array(ps.length).fill(-1);
      owner[fixedP] = fixedN;
      const place = (i: number, seen: Set<number>): boolean => {
        for (const j of edges[i]) {
          if (j === fixedP || seen.has(j)) continue;
          seen.add(j);
          if (owner[j] === -1 || place(owner[j], seen)) {
            owner[j] = i;
            return true;
          }
        }
        return false;
      };
      return ns.every((_, i) => i === fixedN || place(i, new Set()));
    };
    ns.forEach((n, i) => {
      if (n.language) return;
      const candidates = edges[i].filter((j) => possible(i, j));
      const languages = new Set(candidates.map((j) => ps[j].language));
      if (candidates.length && languages.size === 1 && !languages.has(""))
        result.push({
          type,
          index: n.index,
          language: [...languages][0],
          method:
            candidates.length === 1
              ? "unique-assignment"
              : "language-consensus",
        });
    });
  }
  return result;
}
