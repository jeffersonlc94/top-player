import { categoryKey, CLASSIFICATION_VERSION, normalizeMedia } from "../models/catalog";
import { importReport } from "./diagnostics";
import { timeSlice } from "../performance/tasks";
import type { ImportOptions } from "./importing";
import type { Source, Media } from "../models";
import { request, validUrl } from "../security/urls";
import { posterUrl, sharedPosterUrls, usablePoster } from "../services/artwork";
export async function xtream(
  source: Source,
  action = "",
  extra: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const base = new URL(source.url);
  base.pathname = base.pathname.replace(
    /(?:\/(?:player_api|get)\.php)?\/?$/i,
    "/",
  );
  base.search = "";
  base.hash = "";
  const url = new URL("player_api.php", base);
  url.search = new URLSearchParams({
    username: source.username || "",
    password: source.password || "",
    ...(action ? { action } : {}),
    ...extra,
  }).toString();
  return (await request(url.href, signal)).json();
}
export function accountExpiration(value: unknown): Source["expiresAt"] {
  if (value === null) return null;
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim())))
    return undefined;
  const seconds = Number(value);
  const timestamp = seconds * 1000;
  if (Number.isSafeInteger(seconds) && seconds > 0 && Number.isFinite(new Date(timestamp).getTime()))
    return timestamp;
}

export async function importXtream(s: Source, options: ImportOptions = {}) {
  const cooperate = timeSlice();
  const auth = await xtream(s, "", {}, options.signal);
  if (![1, "1", true].includes(auth.user_info?.auth))
    throw Error("Problema de autorização");
  s.expiresAt = accountExpiration(auth.user_info.exp_date);
  s.expirationCheckedAt = Date.now();
  options.onProgress?.(5);
  const items: Media[] = [];
  s.categories = [];
  let input = 0,
    invalid = 0,
    duplicates = 0;
  const seen = new Set<string>(),
    warnings: string[] = [];
  for (const [kind, action, cat] of [
    ["live", "get_live_streams", "get_live_categories"],
    ["movie", "get_vod_streams", "get_vod_categories"],
    ["series", "get_series", "get_series_categories"],
  ] as const) {
    options.signal?.throwIfAborted();
    // An unavailable endpoint must never silently replace a complete saved catalogue with a partial one.
    const categories = await xtream(s, cat, {}, options.signal);
    if (!Array.isArray(categories))
      throw Error("Categorias incompatíveis: " + kind);
    const names = new Map<string, string>();
    for (const c of categories) {
      if (c.category_id == null || typeof c.category_name !== "string") {
        warnings.push("invalid-category:" + kind);
        continue;
      }
      const id = String(c.category_id),
        name = c.category_name.normalize("NFC").trim() || "Sem categoria";
      if (names.has(id) && names.get(id) !== name)
        throw Error("Identificador de categoria ambíguo: " + kind);
      names.set(id, name);
      s.categories.push({ id, name, kind, key: categoryKey(s.id, kind, id) });
    }
    options.onCategories?.(kind, [...new Set(names.values())]);
    const stage = kind === "live" ? 0 : kind === "movie" ? 1 : 2;
    options.onProgress?.(5 + stage * 30 + 5);
    const rows = await xtream(s, action, {}, options.signal);
    if (!Array.isArray(rows)) throw Error("Catálogo incompatível: " + kind);
    options.onProgress?.(5 + stage * 30 + 10);
    const availableArtwork: { item: Media; urls: string[] }[] = [];
    let batch: Media[] = [];
    let processed = 0;
    for (const r of rows) {
      options.signal?.throwIfAborted();
      await cooperate();
      input++;
      if (++processed % 1000 === 0)
        options.onProgress?.(5 + stage * 30 + 10 + Math.floor(processed / rows.length * 15));
      const rawId = kind === "series" ? r.series_id : r.stream_id;
      if (rawId == null || !String(rawId).trim()) {
        invalid++;
        continue;
      }
      const externalId = String(rawId),
        id = s.id + ":" + kind + ":" + externalId;
      if (seen.has(id)) {
        duplicates++;
        continue;
      }
      seen.add(id);
      const categoryId =
        r.category_id == null ? undefined : String(r.category_id);
      if (categoryId && !names.has(categoryId))
        warnings.push("missing-category:" + kind);
      const direct = r.direct_source || r.stream_url;
      let url: string | undefined;
      try {
        url = direct
          ? validUrl(direct, s.allowHttp).href
          : kind === "series"
            ? undefined
            : xtreamStreamUrl(
                s,
                kind,
                externalId,
                kind === "live"
                  ? auth.user_info?.allowed_output_formats?.includes("ts")
                    ? "ts"
                    : auth.user_info?.allowed_output_formats?.includes("m3u8")
                      ? "m3u8"
                      : undefined
                  : r.container_extension,
              );
      } catch {
        warnings.push("invalid-stream-url:" + kind);
      }
      const item = normalizeMedia({
        id,
        sourceId: s.id,
        externalId,
        title: typeof r.name === "string" ? r.name : "Sem título",
        kind,
        category: names.get(categoryId || "") || "Sem categoria",
        categoryId,
        categoryKey: categoryKey(s.id, kind, categoryId || "uncategorized"),
        classification: "xtream-endpoint",
        ...(kind === "series" ? { seriesId: id } : {}),
        image: kind === "live" ? posterUrl(r.stream_icon || r.cover, s.url) : undefined,
        description: typeof r.plot === "string" ? r.plot : undefined,
        year: r.year ? String(r.year) : undefined,
        added: Date.now(),
        tvgId:
          typeof r.epg_channel_id === "string" ? r.epg_channel_id : undefined,
        url,
      }, s);
      item.classificationVersion = CLASSIFICATION_VERSION;
      if (item.kind === "movie" || item.kind === "series") {
        const urls = [r.cover, r.stream_icon, r.movie_image, r.poster]
          .map((value) => posterUrl(value, s.url))
          .filter((url): url is string => !!url);
        if (urls.length) availableArtwork.push({ item, urls });
      }
      if (item.kind === "unknown") warnings.push("conflicting-stream-type:" + kind);
      items.push(item);
      batch.push(item);
      if (batch.length >= 1000) {
        options.onBatch?.(batch);
        batch = [];
      }
    }
    options.onBatch?.(batch);
    function* artwork() {
      for (const { item, urls } of availableArtwork)
        for (const image of urls) yield { title: item.title, kind: item.kind, image };
    }
    const generic = sharedPosterUrls(artwork());
    for (const { item, urls } of availableArtwork) {
      item.image = urls.find((url) => usablePoster(url, item.title, generic));
      await cooperate();
    }
    options.onProgress?.(5 + (stage + 1) * 30);
  }
  s.importReport = importReport(s, items, input, invalid, duplicates, [
    ...new Set(warnings),
  ]);
  options.onProgress?.(100);
  return items;
}
export async function episodes(s: Source, m: Media) {
  return episodeRows(s, m, await xtream(s, "get_series_info", { series_id: m.externalId }));
}
export function episodeRows(s: Source, m: Media, data: { episodes?: Record<string, unknown> }) {
  const items: Media[] = [];
  for (const [season, rows] of Object.entries(data.episodes || {})) {
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (!r || r.id == null || !/^\d+$/.test(String(r.id))) continue;
      const direct = r.direct_source || r.stream_url;
      const canonical = xtreamStreamUrl(s, "series", String(r.id), r.container_extension);
      let url = canonical;
      if (typeof direct === "string" && direct.trim()) {
        try {
          url = validUrl(direct, s.allowHttp).href;
        } catch {
          // The provider's episode ID still supplies a valid Xtream route.
        }
      }
      items.push({
        id: s.id + ":series:" + m.externalId + ":episode:" + r.id,
        seriesId: m.seriesId || m.id,
        categoryId: m.categoryId,
        categoryKey: m.categoryKey,
        classification: "xtream-endpoint",
        classificationVersion: CLASSIFICATION_VERSION,
        sourceId: s.id,
        externalId: String(r.id),
        title:
          typeof r.title === "string"
            ? r.title
            : `Episódio ${Number(r.episode_num) || 0}`,
        series: m.title,
        kind: "series",
        season: Number(season),
        episode: Number(r.episode_num),
        category: m.category,
        image: r.info?.movie_image,
        duration:
          Number(r.info?.duration_secs) > 0
            ? Number(r.info.duration_secs) * 1000
            : undefined,
        genre: typeof r.info?.genre === "string" ? r.info.genre : undefined,
        director:
          typeof r.info?.director === "string" ? r.info.director : undefined,
        year:
          typeof r.info?.releasedate === "string"
            ? r.info.releasedate.slice(0, 4)
            : undefined,
        description: typeof r.info?.plot === "string" ? r.info.plot : undefined,
        url,
        added: Date.now(),
      });
    }
  }
  return items;
}

export async function movieInfo(
  source: Source,
  item: Media,
): Promise<Partial<Media>> {
  const data = await xtream(source, "get_vod_info", {
    vod_id: item.externalId,
  });
  const info = data.info || {};
  const raw = data.movie_data?.direct_source || data.movie_data?.stream_url;
  return {
    description: typeof info.plot === "string" ? info.plot : item.description,
    image: info.movie_image || item.image,
    year:
      typeof info.releasedate === "string"
        ? info.releasedate.slice(0, 4)
        : item.year,
    duration:
      Number(info.duration_secs) > 0
        ? Number(info.duration_secs) * 1000
        : item.duration,
    ...(raw ? { url: validUrl(raw, source.allowHttp).href } : {}),
  };
}

export function xtreamStreamUrl(
  s: Source,
  kind: "live" | "movie" | "series",
  id: string,
  extension: unknown,
) {
  if (
    !s.username ||
    !s.password ||
    !/^\d+$/.test(id) ||
    typeof extension !== "string" ||
    !["ts", "m3u8", "mp4", "mkv", "avi", "mov", "m4v", "mpd"].includes(
      extension.toLowerCase(),
    )
  )
    return;
  const base = new URL(s.url);
  base.pathname = base.pathname.replace(/(?:\/(?:player_api|get)\.php)?\/?$/i, "/");
  base.search = "";
  base.hash = "";
  return validUrl(
    new URL(
      `${kind}/${encodeURIComponent(s.username)}/${encodeURIComponent(s.password)}/${id}.${extension.toLowerCase()}`,
      base,
    ).href,
    s.allowHttp,
  ).href;
}
