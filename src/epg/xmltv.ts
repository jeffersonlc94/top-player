import { XMLParser } from "fast-xml-parser";
import type { Programme } from "../models";
export function xmltvTime(value: string) {
  const m = value.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])(\d{2})(\d{2})$/,
  );
  if (!m) return NaN;
  return (
    Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) -
    (m[7] === "+" ? 1 : -1) * (+m[8] * 60 + +m[9]) * 60000
  );
}
export async function parseXMLTV(xml: string, sourceId: string) {
  if (/<!ENTITY/i.test(xml) || /<!DOCTYPE[^>]*\[/i.test(xml))
    throw Error("XML com entidades não permitido");
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    processEntities: false,
    parseTagValue: false,
  });
  const out: Programme[] = [];
  const pattern = /<programme\b[^>]*>[\s\S]*?<\/programme>/g;
  let match;
  let i = 0;
  const label = (v: any): string =>
    String(
      Array.isArray(v)
        ? label(v[0])
        : typeof v === "object"
          ? (v?.["#text"] ?? "")
          : (v ?? ""),
    );
  const names = new Map<string, string[]>();
  for (const channel of xml.matchAll(/<channel\b[^>]*>[\s\S]*?<\/channel>/g)) {
    const c = parser.parse(channel[0]).channel;
    const labels = Array.isArray(c["display-name"])
      ? c["display-name"]
      : [c["display-name"]];
    names.set(String(c["@id"]), labels.map(label).filter(Boolean));
  }
  while ((match = pattern.exec(xml))) {
    const p = parser.parse(match[0]).programme;
    const start = xmltvTime(p["@start"] || ""),
      end = xmltvTime(p["@stop"] || "");
    if (Number.isFinite(start) && end > start)
      out.push({
        id: sourceId + ":" + p["@channel"] + ":" + start,
        sourceId,
        channel: p["@channel"],
        channelNames: names.get(String(p["@channel"])),
        title: label(p.title) || "Sem título",
        description: label(p.desc),
        start,
        end,
      });
    if (++i % 500 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return out;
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
