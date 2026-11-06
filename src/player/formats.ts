import type { Media, StreamFormat } from "../models";
export const formatLabels: Record<StreamFormat, string> = {
  auto: "Automático",
  ts: "MPEG-TS",
  hls: "HLS",
  mp4: "MP4",
  dash: "MPEG-DASH",
};
export function identifyFormat(url: string | undefined): StreamFormat {
  try {
    const p = new URL(url || "").pathname.toLowerCase();
    if (p.endsWith(".m3u8")) return "hls";
    if (p.endsWith(".mpd")) return "dash";
    if (p.endsWith(".ts")) return "ts";
    if (p.endsWith(".mp4")) return "mp4";
  } catch {}
  return "auto";
}
export function formatsFor(item: Media) {
  const values = new Set<StreamFormat>(["auto"]);
  const format = identifyFormat(item.url);
  if (format !== "auto") values.add(format);
  for (const [k, v] of Object.entries(item.variants || {}))
    if (v) values.add(k as StreamFormat);
  return [...values];
}
export function playbackUrl(item: Media, preference: StreamFormat) {
  return (preference !== "auto" && item.variants?.[preference]) || item.url;
}
