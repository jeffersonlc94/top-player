import { timeSlice } from "../performance/tasks";
import { discoveredEpg, type ImportOptions } from "./importing";
import {
  identifyContent,
  categoryKey,
  CLASSIFICATION_VERSION,
  episodeNumbers,
} from "../models/catalog";
import { importReport } from "./diagnostics";
import { identifyFormat } from "../player/formats";
import type { Media, Source } from "../models";
import { validUrl } from "../security/urls";
import { posterUrl, usablePoster } from "../services/artwork";

function playlistArtwork(meta: Record<string, string>, base: string, live: boolean, title: string) {
  for (const field of live ? ["tvg-logo", "logo", "cover", "poster"] : ["poster", "cover", "tvg-logo", "logo"]) {
    const url = posterUrl(meta[field], base);
    if (url && (live || usablePoster(url, title))) return url;
  }
}
export function attributes(line: string) {
  return Object.fromEntries(
    [...line.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [
      m[1].toLowerCase(),
      m[2] ?? m[3],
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
  const groupKeys = new Map<string, string>(),
    seriesIds = new Map<string, string>();
  let meta: Record<string, string> = {},
    title = "";
  let input = 0,
    invalid = 0,
    duplicates = 0;
  const warnings: string[] = [];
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
      meta["extinf-duration"] = line.match(/^#EXTINF:([+-]?[\d.]+)/)?.[1] || "";
      let quoted = "",
        comma = -1;
      for (let j = 0; j < line.length; j++) {
        if (line[j] === '"' || line[j] === "'") {
          if (!quoted) quoted = line[j];
          else if (quoted === line[j]) quoted = "";
        }
        if (line[j] === "," && !quoted) {
          comma = j;
          break;
        }
      }
      title = (
        comma >= 0 ? line.slice(comma + 1) : meta["tvg-name"] || ""
      ).trim();
    } else if (line.startsWith("#EXTGRP:")) {
      if (!meta["group-title"]) meta["group-title"] = line.slice(8).trim();
    } else if (line && !line.startsWith("#")) {
      input++;
      try {
        const url = validUrl(line, source.allowHttp).href;
        const category = (meta["group-title"] || "Sem categoria")
          .normalize("NFC")
          .trim();
        const identification = identifyContent(title, category, url, meta);
        const kind = identification.kind;
        const ep =
          kind === "series"
            ? episodeNumbers(title) ||
              (meta["series-name"] && meta["episode-number"]
                ? {
                    series: meta["series-name"],
                    season: Number(meta["season-number"] || 1),
                    episode: Number(meta["episode-number"]),
                  }
                : undefined)
            : undefined;
        const categoryId = meta["category-id"] || meta["group-id"];
        const groupIdentity = kind + "\n" + (categoryId || category);
        let groupKey = groupKeys.get(groupIdentity);
        if (!groupKey) {
          groupKey = categoryKey(source.id, kind, categoryId || category);
          groupKeys.set(groupIdentity, groupKey);
        }
        let seriesId: string | undefined;
        if (ep) {
          const identity = category + "\n" + (meta["series-id"] || ep.series);
          seriesId = seriesIds.get(identity);
          if (!seriesId) {
            seriesId =
              source.id +
              ":m3u:series-root:" +
              encodeURIComponent(category) +
              ":" +
              encodeURIComponent(meta["series-id"] || ep.series);
            seriesIds.set(identity, seriesId);
          }
        }
        const externalId = meta["tvg-id"] || url;
        const id = `${source.id}:m3u:${kind}:${url}:${encodeURIComponent(category)}`;
        const existing = out.get(id);
        if (existing) {
          duplicates++;
          meta = {};
          title = "";
          continue;
        }
        const format = identifyFormat(url);
        const retainedMeta = Object.fromEntries(
          Object.entries(meta).filter(
            ([k, v]) =>
              [
                "stream-type",
                "content-type",
                "media-type",
                "tvg-type",
                "type",
                "series-id",
                "series-name",
                "tvg-series",
                "season-number",
                "episode-number",
              ].includes(k) ||
              (k === "extinf-duration" && Number(v) > 0),
          ),
        );
        const item: Media = {
          id,
          sourceId: source.id,
          externalId,
          title: title || meta["tvg-name"] || "Sem título",
          kind,
          category,
          categoryId,
          categoryKey: groupKey,
          seriesId,
          classification: identification.reason,
          classificationVersion: CLASSIFICATION_VERSION,
          classificationMeta: Object.keys(retainedMeta).length
            ? retainedMeta
            : undefined,
          url,
          image: playlistArtwork(meta, source.url, kind === "live", title),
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
        invalid++;
        if (!warnings.includes("invalid-entry")) warnings.push("invalid-entry");
      }
      meta = {};
      title = "";
    }
    await cooperate();
  }
  options.onBatch?.(batch);
  for (const m of out.values())
    if (m.series && m.episode) {
      await cooperate();
      const id = m.seriesId!;
      const existing = out.get(id);
      if (existing) {
        if (!existing.image && m.image) existing.image = m.image;
      } else
        out.set(id, {
          id,
          sourceId: source.id,
          externalId: m.series,
          title: m.series,
          kind: "series",
          category: m.category,
          categoryId: m.categoryId,
          categoryKey: m.categoryKey,
          seriesId: id,
          classification: m.classification,
          classificationVersion: CLASSIFICATION_VERSION,
          ...(m.classificationMeta?.["series-id"] ? {
            classificationMeta: { "series-id": m.classificationMeta["series-id"] },
          } : {}),
          image: m.image,
          added: Date.now(),
        });
    }
  const rows = [...out.values()];
  out.clear();
  seriesIds.clear();
  groupKeys.clear();
  const definitions = new Map<
    string,
    NonNullable<Source["categories"]>[number]
  >();
  for (const m of rows)
    if (!definitions.has(m.categoryKey!))
      definitions.set(m.categoryKey!, {
        id: m.categoryId || m.category,
        key: m.categoryKey!,
        kind: m.kind,
        name: m.category,
      });
  source.categories = [...definitions.values()];
  source.importReport = importReport(
    source,
    rows,
    input,
    invalid,
    duplicates,
    warnings,
  );
  return rows;
}

function stableKey(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++)
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}
