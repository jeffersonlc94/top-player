import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { Programme } from "../models";
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Só as entidades padrão do XML; as declaradas em DTD continuam recusadas. */
export function decodeXml(value: string) {
  return value.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([\da-f]{1,6}));/gi, (raw, name, dec, hex) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : raw;
  });
}
export function xmltvTime(value: string) {
  const m = String(value).match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*(?:([+-])(\d{2})(\d{2})|Z|UTC|GMT))?$/,
  );
  if (!m) return NaN;
  const [year, month, day, hour, minute, second] = m
    .slice(1, 7)
    .map((v) => Number(v || 0));
  const utc = Date.UTC(year, month - 1, day, hour, minute, second),
    date = new Date(utc);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    Number(m[8] || 0) > 14 ||
    Number(m[9] || 0) > 59
  )
    return NaN;
  return (
    utc -
    (m[7] === "+" ? 1 : -1) *
      (Number(m[8] || 0) * 60 + Number(m[9] || 0)) *
      60000
  );
}
export async function parseXMLTVStream(
  chunks: AsyncIterable<string>,
  sourceId: string,
  emit: (rows: Programme[]) => Promise<void>,
) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    processEntities: false,
    parseTagValue: false,
  });
  const label = (v: any): string =>
    Array.isArray(v)
      ? label(v[0])
      : decodeXml(String((typeof v === "object" ? v?.["#text"] : v) ?? "")).slice(0, 12000);
  const names = new Map<string, string[]>(),
    declared = new Set<string>();
  let buffer = "",
    tail = "",
    opened = false,
    closed = false,
    count = 0,
    batch: Programme[] = [],
    lastYield = performance.now();
  for await (const text of chunks) {
    const check = tail + text;
    if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(check))
      throw Error("XML com entidades não permitido");
    tail = check.slice(-256);
    opened ||= /<tv(?:\s|>)/.test(check);
    closed ||= /<\/tv\s*>/.test(check);
    buffer += text;
    for (;;) {
      const begin = buffer.search(/<(?:programme|channel)\b/);
      if (begin < 0) {
        buffer = buffer.slice(-128);
        break;
      }
      if (begin > 0) buffer = buffer.slice(begin);
      const channel = buffer.startsWith("<channel"),
        tag = channel ? "channel" : "programme",
        end = buffer.indexOf("</" + tag + ">");
      const selfClosing = buffer.match(/^<(?:channel|programme)\b[^>]*\/>/);
      if (end < 0 && !selfClosing) {
        if (buffer.length > 262144) throw Error("Registro XMLTV excedido");
        break;
      }
      const length = selfClosing ? selfClosing[0].length : end + tag.length + 3;
      if (length > 262144) throw Error("Registro XMLTV excedido");
      const fragment = buffer.slice(0, length);
      buffer = buffer.slice(fragment.length);
      if (XMLValidator.validate(fragment) !== true)
        throw Error("Registro XMLTV incompleto");
      const record = parser.parse(fragment)[tag];
      if (channel) {
        const id = decodeXml(String(record["@id"] || "")).trim();
        if (id) {
          const values = (
            Array.isArray(record["display-name"])
              ? record["display-name"]
              : [record["display-name"]]
          )
            .map(label)
            .filter(Boolean);
          if (
            declared.has(id) &&
            JSON.stringify(names.get(id)) !== JSON.stringify(values)
          )
            throw Error("Identificador XMLTV duplicado");
          declared.add(id);
          names.set(
            id,
            values.map((v) => v.slice(0, 256)),
          );
        }
      } else {
        const id = decodeXml(String(record["@channel"] || "")).trim(),
          start = xmltvTime(record["@start"] || ""),
          end = xmltvTime(record["@stop"] || "");
        if (
          id &&
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          end > start
        ) {
          batch.push({
            id: sourceId + ":" + id + ":" + start,
            sourceId,
            channel: id,
            title: label(record.title) || "Sem título",
            description: label(record.desc),
            genre: (Array.isArray(record.category)
              ? record.category
              : [record.category]
            )
              .map(label)
              .filter(Boolean)
              .join(", "),
            start,
            end,
          });
          if (!names.has(id)) names.set(id, []);
          count++;
        }
        if (batch.length >= 256) {
          await emit(batch);
          batch = [];
        }
      }
      if (performance.now() - lastYield > 5) {
        await new Promise((r) => setTimeout(r, 0));
        lastYield = performance.now();
      }
    }
  }
  if (!opened || !closed || /<(?:programme|channel)\b/.test(buffer))
    throw Error("Arquivo XMLTV incompleto");
  if (batch.length) await emit(batch);
  return { names, count };
}
export async function parseXMLTV(xml: string, sourceId: string) {
  const rows: Programme[] = [];
  const result = await parseXMLTVStream(
    (async function* () {
      yield xml;
    })(),
    sourceId,
    async (batch) => {
      rows.push(...batch);
    },
  );
  return rows.map((p) => ({ ...p, channelNames: result.names.get(p.channel) }));
}
export function nowNext(
  programmes: Programme[],
  channel: string,
  now = Date.now(),
) {
  const rows = programmes
    .filter((p) => p.channel === channel && p.end > now)
    .sort((a, b) => a.start - b.start);
  return {
    current: rows.find((p) => p.start <= now),
    next: rows.find((p) => p.start > now),
  };
}
