import { classify } from "../models/catalog";
import type { Source, Settings, SubtitleStyle } from "../models";
export function sourceConfiguration(value: unknown): Source {
  const v = value as Record<string, unknown>;
  if (!v || typeof v !== "object") throw Error("Fonte inválida");
  const str = (key: string, max = 4096) => {
    if (v[key] === undefined) return "";
    if (typeof v[key] !== "string" || (v[key] as string).length > max)
      throw Error("Campo de fonte inválido");
    return v[key] as string;
  };
  const id = str("id", 120),
    name = str("name", 120),
    url = str("url");
  if (
    !/^[a-zA-Z0-9:_-]{1,120}$/.test(id) ||
    !name.trim() ||
    !["m3u", "xtream", "direct"].includes(String(v.type))
  )
    throw Error("Identificação de fonte inválida");
  const allowHttp = v.allowHttp === true;
  for (const raw of [url, str("epg")])
    if (raw) {
      const u = new URL(raw);
      if (
        u.username ||
        u.password ||
        (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:"))
      )
        throw Error("Use HTTPS ou autorize HTTP na fonte");
    }
  if (!url) throw Error("URL obrigatória");
  return {
    id,
    name: name.trim(),
    type: v.type as Source["type"],
    url,
    username: str("username", 1024) || undefined,
    password: str("password", 1024) || undefined,
    epg: str("epg") || undefined,
    kind: classify(name, str("category"), url, "live"),
    enabled: v.enabled !== false,
    allowHttp,
    interval: Math.max(0, Math.min(168, Number(v.interval) || 0)),
    updated: typeof v.updated === "number" ? v.updated : undefined,
    gateway: v.gateway === true,
    image: str("image") || undefined,
    description: str("description", 10000) || undefined,
    category: str("category", 200) || undefined,
  };
}
export function settingsConfiguration(input: unknown): Partial<Settings> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Preferências inválidas");
  const v = input as Record<string, unknown>,
    out: Record<string, unknown> = {};
  const enums: Record<string, string[]> = {
    theme: ["black", "graphite"],
    player: ["auto", "html5"],
    streamFormat: ["auto", "ts", "hls", "mp4", "dash"],
    clockFormat: ["24h", "12h"],
  };
  for (const [k, allowed] of Object.entries(enums))
    if (v[k] !== undefined) {
      if (!allowed.includes(String(v[k]))) throw Error("Opção inválida");
      out[k] = v[k];
    }
  for (const k of [
    "retry",
    "probeLanguages",
    "autoNext",
    "restoreSection",
    "showClock",
    "tmdbEnabled",
    "gatewayEnabled",
  ])
    if (v[k] !== undefined) {
      if (typeof v[k] !== "boolean") throw Error("Opção inválida");
      out[k] = v[k];
    }
  for (const k of [
    "gatewayUrl",
    "gatewayToken",
    "tmdbToken",
    "audioLanguage",
    "subtitleLanguage",
  ])
    if (v[k] !== undefined) {
      if (typeof v[k] !== "string" || v[k].length > 4096)
        throw Error("Campo inválido");
      out[k] = v[k];
    }
  if (out.gatewayUrl) {
    const u = new URL(String(out.gatewayUrl));
    if (u.protocol !== "https:" || u.username || u.password)
      throw Error("Gateway exige HTTPS");
  }
  if (v.accent !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(String(v.accent))) throw Error("Cor inválida");
    out.accent = v.accent;
  }
  for (const k of ["initialBuffer", "resumeBuffer"])
    if (v[k] !== undefined) {
      const n = Number(v[k]);
      if (!Number.isInteger(n) || (n !== 0 && (n < 5 || n > 30)))
        throw Error("Buffer deve ser automático ou de 5 a 30 segundos");
      out[k] = n;
    }
  if (v.homeHighlightsSeconds !== undefined) {
    if (![0, 10, 20, 30, 60, 120].includes(Number(v.homeHighlightsSeconds)))
      throw Error();
    out.homeHighlightsSeconds = Number(v.homeHighlightsSeconds);
  }
  if (v.epgShift !== undefined) {
    const n = Number(v.epgShift);
    if (!Number.isInteger(n) || n < -720 || n > 720)
      throw Error("Ajuste EPG invalido");
    out.epgShift = n;
  }
  if (v.cacheMB !== undefined) {
    const n = Number(v.cacheMB);
    if (!Number.isFinite(n) || n < 10 || n > 500)
      throw Error("Limite de cache inválido");
    out.cacheMB = n;
  }
  if (v.subtitles !== undefined) {
    const s = v.subtitles as SubtitleStyle;
    if (
      !s ||
      !/^#[0-9a-f]{6}$/i.test(s.color) ||
      !/^#[0-9a-f]{6}$/i.test(s.background) ||
      !["Arial", "Verdana", "Georgia", "monospace"].includes(s.font) ||
      !["bottom", "middle", "top"].includes(s.position) ||
      s.size < 24 ||
      s.size > 72 ||
      s.opacity < 0 ||
      s.opacity > 1 ||
      ["enabled", "bold", "outline", "shadow"].some(
        (k) => typeof (s as any)[k] !== "boolean",
      )
    )
      throw Error("Estilo de legenda inválido");
    out.subtitles = { ...s };
  }
  return out as Partial<Settings>;
}
