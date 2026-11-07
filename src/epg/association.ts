import type { Media, Programme } from "../models";
export const epgKey = (value: string) =>
  String(value || "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("pt-BR");
export function epgIndex(programmes: Programme[], shiftMinutes = 0) {
  const map = new Map<string, Programme[]>(),
    aliases = new Map<string, Set<string>>();
  for (const original of programmes) {
    if (
      !original?.channel ||
      !original.sourceId ||
      !Number.isFinite(original.start) ||
      !Number.isFinite(original.end) ||
      original.end <= original.start
    )
      continue;
    const p = shiftMinutes
      ? {
          ...original,
          start: original.start + shiftMinutes * 60000,
          end: original.end + shiftMinutes * 60000,
        }
      : original;
    const key = p.sourceId + "\n" + epgKey(p.channel);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(p);
    for (const alias of p.channelNames || []) {
      const a = p.sourceId + "\n" + epgKey(alias);
      if (!aliases.has(a)) aliases.set(a, new Set());
      aliases.get(a)!.add(key);
    }
  }
  for (const rows of map.values()) rows.sort((a, b) => a.start - b.start);
  return { map, aliases };
}
export function channelProgrammes(
  index: ReturnType<typeof epgIndex>,
  media: Media,
) {
  if (media.tvgId) {
    const rows = index.map.get(media.sourceId + "\n" + epgKey(media.tvgId));
    if (rows) return rows;
  }
  const aliases = index.aliases.get(
    media.sourceId + "\n" + epgKey(media.title),
  );
  if (aliases?.size === 1) return index.map.get([...aliases][0]) || [];
  return [];
}
export function currentNext(rows: Programme[], now = Date.now()) {
  return {
    current: rows.find((p) => p.start <= now && p.end > now),
    next: rows.find((p) => p.start > now),
  };
}
