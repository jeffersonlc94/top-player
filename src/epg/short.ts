import { invalidateEpg } from "./repository";
import { db } from "../database/db";
import { xtream } from "../providers/XtreamProvider";
import type { Media, Source, Programme } from "../models";
const cache = new Map<string, { until: number; task: Promise<Programme[]> }>();
function decode(value: unknown) {
  const raw = typeof value === "string" ? value : "";
  try {
    if (!raw || raw.length % 4 || !/^[a-z0-9+/]+=*$/i.test(raw)) return raw;
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)),
    );
  } catch {
    return raw;
  }
}
export async function shortEpg(source: Source, item: Media) {
  let id = source.type === "xtream" ? item.externalId : "";
  if (!id && item.url)
    try {
      const u = new URL(item.url);
      if (u.origin === new URL(source.url).origin)
        id =
          u.pathname.match(
            /\/(?:live\/)?[^/]+\/[^/]+\/(\d+)(?:\.(?:ts|m3u8))?$/i,
          )?.[1] || "";
    } catch {}
  if (!/^\d+$/.test(id) || !source.username || !source.password) return [];
  const key = source.id + ":" + id;
  const found = cache.get(key);
  if (found && found.until > Date.now()) return found.task;
  const bridge =
    source.type === "xtream"
      ? source
      : { ...source, url: new URL("./", source.url).href };
  const task = xtream(
    bridge,
    "get_short_epg",
    { stream_id: id, limit: "20" },
    AbortSignal.timeout(10000),
  )
    .then(async (data) => {
      const rows: Programme[] = [];
      for (const p of Array.isArray(data.epg_listings)
        ? data.epg_listings
        : []) {
        const start = Number(p.start_timestamp) * 1000,
          end = Number(p.stop_timestamp || p.end_timestamp) * 1000;
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
          continue;
        rows.push({
          id: source.id + ":short:" + id + ":" + start,
          sourceId: source.id,
          channel: item.tvgId || "xtream:" + id,
          channelNames: [item.title],
          title: decode(p.title) || "Sem título",
          description: decode(p.description),
          start,
          end,
        });
      }
      if (rows.length) {
        await db.epg.bulkPut(rows);
        invalidateEpg();
      }
      return rows;
    })
    .catch(() => []);
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + 300000, task });
  return task;
}
