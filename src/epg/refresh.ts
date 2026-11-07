import { db, type EpgChunk, type EpgChannel } from "../database/db";
import type { Source, Programme } from "../models";
import { request, validUrl } from "../security/urls";
import { parseXMLTVStream } from "./xmltv";
import { epgKey } from "./association";
import { invalidateEpg } from "./repository";
export async function* responseText(response: Response) {
  if (!response.body) {
    yield await response.text();
    return;
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 512 * 1048576) throw Error("EPG excedido");
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
export async function importEpg(source: Source, suppliedResponse?: Response) {
  if (!suppliedResponse) {
    if (!source.epg) throw Error("Fonte sem EPG");
    validUrl(source.epg, source.allowHttp);
  }
  const generation = crypto.randomUUID(),
    sample: Programme[] = [];
  let sequence = 0,
    first = Infinity,
    last = -Infinity;
  try {
    const response =
      suppliedResponse ||
      (await request(source.epg!, AbortSignal.timeout(120000)));
    const result = await parseXMLTVStream(
      responseText(response),
      source.id,
      async (batch) => {
        if (sample.length < 1000)
          sample.push(...batch.slice(0, 1000 - sample.length));
        const groups = new Map<string, Programme[]>();
        for (const row of batch) {
          first = Math.min(first, row.start);
          last = Math.max(last, row.end);
          const key = row.channel + "\n" + Math.floor(row.start / 86400000);
          const rows = groups.get(key) || [];
          rows.push(row);
          groups.set(key, rows);
        }
        const records: EpgChunk[] = [];
        for (const rows of groups.values()) {
          const blob = new Blob([JSON.stringify(rows)], {
            type: "application/json",
          });
          let payload = blob,
            compressed = false;
          if (blob.size > 1000 && typeof CompressionStream === "function") {
            const packed = await new Response(
              blob.stream().pipeThrough(new CompressionStream("gzip")),
            ).blob();
            if (packed.size < blob.size) {
              payload = packed;
              compressed = true;
            }
          }
          records.push({
            id: generation + ":" + sequence++,
            sourceId: source.id,
            generation,
            channel: rows[0].channel,
            start: Math.min(...rows.map((p) => p.start)),
            end: Math.max(...rows.map((p) => p.end)),
            payload,
            compressed,
            count: rows.length,
          });
        }
        await db.epgChunks.bulkPut(records);
        await new Promise((r) => setTimeout(r, 0));
      },
    );
    if (!result.count) throw Error("EPG sem programas válidos");
    const channels: EpgChannel[] = [...result.names].map(
      ([channel, names]) => ({
        id: generation + "\n" + channel,
        sourceId: source.id,
        generation,
        channel,
        key: epgKey(channel),
        names,
        aliases: names.map((name) => generation + "\n" + epgKey(name)),
      }),
    );
    await db.transaction(
      "rw",
      db.epgState,
      db.epgChannels,
      db.epg,
      db.sources,
      async () => {
        await db.epgChannels.bulkPut(channels);
        await db.epgState.put({
          sourceId: source.id,
          generation,
          count: result.count,
          start: first,
          end: last,
        });
        await db.epg.where("sourceId").equals(source.id).delete();
        await db.epg.bulkPut(
          sample.map((p) => ({
            ...p,
            channelNames: result.names.get(p.channel),
          })),
        );
        await db.sources.update(source.id, { epgUpdated: Date.now() });
      },
    );
    invalidateEpg();
    await db.epgChunks
      .where("sourceId")
      .equals(source.id)
      .filter((row) => row.generation !== generation)
      .delete()
      .catch(() => {});
    await db.epgChannels
      .where("sourceId")
      .equals(source.id)
      .filter((row) => row.generation !== generation)
      .delete()
      .catch(() => {});
    return result.count;
  } catch (error) {
    await db.epgChunks
      .where("generation")
      .equals(generation)
      .delete()
      .catch(() => {});
    throw error;
  }
}

export async function clearEpg(sourceId: string) {
  await db.transaction(
    "rw",
    [db.epg, db.epgChunks, db.epgChannels, db.epgState],
    async () => {
      for (const table of [db.epg, db.epgChunks, db.epgChannels])
        await table.where("sourceId").equals(sourceId).delete();
      await db.epgState.delete(sourceId);
    },
  );
  invalidateEpg();
}
