import { classify, episodeNumbers } from "../models/catalog";
import { identifyFormat } from "../player/formats";
import type { Media, Source } from "../models";
import { validUrl } from "../security/urls";
export function attributes(line: string) {
  return Object.fromEntries(
    [...line.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)].map((m) => [
      m[1].toLowerCase(),
      m[2],
    ]),
  );
}
export async function parseM3U(text: string, source: Source): Promise<Media[]> {
  if (/#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE)/.test(text))
    throw Error("Esta URL é um stream HLS. Cadastre como link direto.");
  const out = new Map<string, Media>();
  let meta: Record<string, string> = {},
    title = "";
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("#EXTINF:")) {
      meta = attributes(line);
      let quoted = false,
        comma = -1;
      for (let j = 0; j < line.length; j++) {
        if (line[j] === '"') quoted = !quoted;
        if (line[j] === "," && !quoted) {
          comma = j;
          break;
        }
      }
      title = (
        comma >= 0 ? line.slice(comma + 1) : meta["tvg-name"] || ""
      ).trim();
    } else if (line && !line.startsWith("#")) {
      try {
        const url = validUrl(line, source.allowHttp).href;
        const ep = episodeNumbers(title);
        const category = (meta["group-title"] || "Sem categoria")
          .normalize("NFC")
          .trim();
        const kind = classify(title, category, url, source.kind);
        const externalId = meta["tvg-id"] || url;
        const id = source.id + ":" + externalId;
        const existing = out.get(id);
        const format = identifyFormat(url);
        out.set(id, {
          id,
          sourceId: source.id,
          externalId,
          title: title || meta["tvg-name"] || "Sem título",
          kind,
          category,
          url,
          image: meta["tvg-logo"],
          description:
            meta["description"] || meta["plot"] || meta["tvg-description"],
          year: meta["year"] || meta["release-date"]?.slice(0, 4),
          genre: meta["genre"],
          banner: meta["backdrop"] || meta["tvg-backdrop"],
          duration:
            Number(meta["duration"]) > 0
              ? Number(meta["duration"]) * 1000
              : undefined,
          tvgId: meta["tvg-id"],
          series: ep?.series,
          season: ep?.season,
          episode: ep?.episode,
          variants: {
            ...existing?.variants,
            ...(format !== "auto" ? { [format]: url } : {}),
          },
          added: Date.now(),
        });
      } catch {
        /* ignore malformed entry */
      }
      meta = {};
      title = "";
    }
    if (i % 1000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  for (const m of [...out.values()])
    if (m.series && m.episode) {
      const id = source.id + ":series:" + m.series;
      if (!out.has(id))
        out.set(id, {
          id,
          sourceId: source.id,
          externalId: m.series,
          title: m.series,
          kind: "series",
          category: m.category,
          image: m.image,
          added: Date.now(),
        });
    }
  return [...out.values()];
}
