import { useEffect, useSyncExternalStore, useState } from "react";
import { db, type EpgChannel } from "../database/db";
import type { Media, Programme } from "../models";
import { epgKey } from "./association";
let revision = 0;
const listeners = new Set<() => void>(),
  legacy = new Map<string, Promise<void>>();
const decoded = new Map<string, Promise<Programme[]>>(),
  windows = new Map<string, Promise<Programme[]>>();
const metrics = { reads: 0, hits: 0, decoded: 0, maxRows: 0 };
export const epgRepositoryStats = () => ({
  ...metrics,
  windows: windows.size,
  chunks: decoded.size,
});
export function invalidateEpg() {
  revision++;
  windows.clear();
  decoded.clear();
  legacy.clear();
  listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
async function legacyChannels(sourceId: string) {
  let task = legacy.get(sourceId);
  if (!task) {
    task = (async () => {
      const names = new Map<string, Set<string>>();
      await db.epg
        .where("sourceId")
        .equals(sourceId)
        .each((p) => {
          if (!p.channel) return;
          const set = names.get(p.channel) || new Set<string>();
          for (const name of p.channelNames || []) set.add(name);
          names.set(p.channel, set);
        });
      const generation = "legacy:" + sourceId;
      await db.epgChannels.where("generation").equals(generation).delete();
      await db.epgChannels.bulkPut(
        [...names].map(([channel, labels]) => ({
          id: generation + "\n" + channel,
          sourceId,
          generation,
          channel,
          key: epgKey(channel),
          names: [...labels],
          aliases: [...labels].map((name) => generation + "\n" + epgKey(name)),
        })),
      );
    })();
    legacy.set(sourceId, task);
    if (legacy.size > 16) legacy.delete(legacy.keys().next().value!);
  }
  await task;
}
async function findChannel(
  media: Media,
  generation: string,
): Promise<EpgChannel | null | undefined> {
  if (media.tvgId) {
    const exact = await db.epgChannels.get(
      generation + "\n" + media.tvgId.trim(),
    );
    if (exact) return exact;
    const ids = await db.epgChannels
      .where("[sourceId+generation+key]")
      .equals([media.sourceId, generation, epgKey(media.tvgId)])
      .limit(2)
      .toArray();
    if (ids.length) return ids.length === 1 ? ids[0] : null;
  }
  const names = await db.epgChannels
    .where("aliases")
    .equals(generation + "\n" + epgKey(media.title))
    .limit(2)
    .toArray();
  return names.length === 1 ? names[0] : names.length > 1 ? null : undefined;
}
export async function programmeWindow(
  media: Media,
  start: number,
  end: number,
  shift = 0,
) {
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 3 * 86400000
  )
    return [];
  const key = [
    media.sourceId,
    media.tvgId,
    media.title,
    start,
    end,
    shift,
  ].join("\n");
  const cached = windows.get(key);
  if (cached) {
    metrics.hits++;
    return cached;
  }
  const task = (async () => {
    const state = await db.epgState.get(media.sourceId);
    let channel = state
      ? await findChannel(media, state.generation)
      : undefined;
    if (channel === null) return [];
    if (!channel) {
      await legacyChannels(media.sourceId);
      channel = await findChannel(media, "legacy:" + media.sourceId);
    }
    if (!channel) return [];
    const from = start - shift * 60000,
      to = end - shift * 60000;
    let rows: Programme[] = [];
    if (state && channel.generation === state.generation) {
      metrics.reads++;
      const chunks = await db.epgChunks
        .where("[sourceId+generation+channel]")
        .equals([media.sourceId, state.generation, channel.channel])
        .filter((c) => c.end > from && c.start < to)
        .toArray();
      for (const chunk of chunks) {
        let read = decoded.get(chunk.id);
        if (!read) {
          metrics.decoded++;
          read = (async () => {
            const response = chunk.compressed
              ? new Response(
                  chunk.payload
                    .stream()
                    .pipeThrough(new DecompressionStream("gzip")),
                )
              : new Response(chunk.payload);
            return response.json() as Promise<Programme[]>;
          })();
          decoded.set(chunk.id, read);
          if (decoded.size > 32) decoded.delete(decoded.keys().next().value!);
        }
        for (const p of await read)
          if (p.end > from && p.start < to) rows.push(p);
      }
    }
    const recent = await db.epg
      .where("[sourceId+channel+end]")
      .between(
        [media.sourceId, channel.channel, from],
        [media.sourceId, channel.channel, Infinity],
        false,
        true,
      )
      .filter((p) => p.start < to)
      .limit(128)
      .toArray();
    const unique = new Map<string, Programme | null>();
    for (const p of rows.concat(recent)) {
      if (
        !Number.isFinite(p.start) ||
        !Number.isFinite(p.end) ||
        p.end <= p.start
      )
        continue;
      const key = p.channel + ":" + p.start;
      if (!unique.has(key)) unique.set(key, p);
      else {
        const previous = unique.get(key);
        if (previous && (previous.end !== p.end || previous.title !== p.title))
          unique.set(key, null);
      }
    }
    rows = [...unique.values()]
      .filter((p): p is Programme => p !== null)
      .sort((a, b) => a.start - b.start)
      .slice(0, 128)
      .map((p) =>
        shift
          ? { ...p, start: p.start + shift * 60000, end: p.end + shift * 60000 }
          : p,
      );
    metrics.maxRows = Math.max(metrics.maxRows, rows.length);
    return rows;
  })().catch(() => [] as Programme[]);
  windows.set(key, task);
  if (windows.size > 128) windows.delete(windows.keys().next().value!);
  return task;
}
export function useVisibleEpg(
  channels: Media[],
  start: number,
  end: number,
  shift = 0,
) {
  const version = useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  );
  const key =
    channels.map((m) => m.id + ":" + m.tvgId + ":" + m.title).join("\n") +
    start +
    ":" +
    end +
    ":" +
    shift +
    ":" +
    version;
  const [state, setState] = useState<{
    key: string;
    rows: Map<string, Programme[]>;
  }>({ key: "", rows: new Map() });
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void Promise.all(
        channels.map(
          async (m) =>
            [m.id, await programmeWindow(m, start, end, shift)] as const,
        ),
      ).then((rows) => {
        if (!cancelled) setState({ key, rows: new Map(rows) });
      });
    }, 50);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);
  return {
    rows: state.key === key ? state.rows : new Map<string, Programme[]>(),
    loading: state.key !== key,
  };
}
