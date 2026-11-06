import { timeSlice } from "../performance/tasks";
import { discoveredEpg, type ImportOptions } from "./importing";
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
export async function parseM3U(
  text: string | AsyncIterable<string>,
  source: Source,
  options: ImportOptions = {},
): Promise<Media[]> {
  if (
    typeof text === "string" &&
    /#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE)/.test(text)
  )
    throw Error("Esta URL é um stream HLS. Cadastre como link direto.");
  const out = new Map<string, Media>();
  let meta: Record<string, string> = {},
    title = "";
  const lines = typeof text === "string" ? text.split(/\r?\n/) : text;
  const cooperate = timeSlice();
  let batch: Media[] = [];
  for await (const raw of lines) {
    options.signal?.throwIfAborted();
    const line = raw.trim();
    if (line.startsWith("#EXT-X-"))
      throw Error("Cadastre HLS como link direto");
    if (line.startsWith("#EXTM3U")) discoveredEpg(source, line);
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
        let id = source.id + ":" + externalId;
        const prior = out.get(id);
        if (
          prior &&
          prior.url !== url &&
          prior.title !== (title || meta["tvg-name"] || "Sem título")
        )
          id += ":" + stableKey(url);
        const existing = out.get(id);
        const format = identifyFormat(url);
        const item: Media = {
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
        };
        out.set(id, item);
        batch.push(item);
        if (batch.length >= 1000) {
          options.onBatch?.(batch);
          batch = [];
        }
      } catch {
        /* ignore malformed entry */
      }
      meta = {};
      title = "";
    }
    await cooperate();
  }
  options.onBatch?.(batch);
  for (const m of [...out.values()])
    if (m.series && m.episode) {
      await cooperate();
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

function stableKey(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++)
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}
