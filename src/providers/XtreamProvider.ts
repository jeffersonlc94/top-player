import type { Source, Media } from "../models";
import { request, validUrl } from "../security/urls";
export async function xtream(
  source: Source,
  action = "",
  extra: Record<string, string> = {},
) {
  const url = new URL("player_api.php", source.url.replace(/\/?$/, "/"));
  url.search = new URLSearchParams({
    username: source.username || "",
    password: source.password || "",
    ...(action ? { action } : {}),
    ...extra,
  }).toString();
  return (await request(url.href)).json();
}
export async function importXtream(s: Source) {
  const auth = await xtream(s);
  if (!auth.user_info?.auth) throw Error("Problema de autorização");
  const items: Media[] = [];
  let supported = 0;
  for (const [kind, action, cat] of [
    ["live", "get_live_streams", "get_live_categories"],
    ["movie", "get_vod_streams", "get_vod_categories"],
    ["series", "get_series", "get_series_categories"],
  ] as const) {
    try {
      const rows = await xtream(s, action);
      if (!Array.isArray(rows)) continue;
      supported++;
      const categories = await xtream(s, cat).catch(() => []);
      const names = new Map(
        (Array.isArray(categories) ? categories : []).map((c: any) => [
          String(c.category_id),
          String(c.category_name),
        ]),
      );
      for (const r of rows) {
        const externalId = String(r.stream_id ?? r.series_id);
        const direct = r.direct_source || r.stream_url;
        items.push({
          id: s.id + ":" + kind + ":" + externalId,
          sourceId: s.id,
          externalId,
          title: typeof r.name === "string" ? r.name : "Sem título",
          kind,
          category: names.get(String(r.category_id)) || "Sem categoria",
          image: r.stream_icon || r.cover,
          description: typeof r.plot === "string" ? r.plot : undefined,
          year: r.year ? String(r.year) : undefined,
          added: Date.now(),
          url: direct ? validUrl(direct, s.allowHttp).href : undefined,
        });
      }
    } catch {
      /* capability unavailable */
    }
  }
  if (!supported)
    throw Error("Servidor sem operações de catálogo compatíveis.");
  return items;
}
export async function episodes(s: Source, m: Media) {
  const data = await xtream(s, "get_series_info", { series_id: m.externalId });
  const items: Media[] = [];
  for (const [season, rows] of Object.entries(data.episodes || {}))
    for (const r of rows as any[]) {
      const direct = r.direct_source || r.stream_url;
      items.push({
        id: s.id + ":episode:" + r.id,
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
        url: direct ? validUrl(direct, s.allowHttp).href : undefined,
        added: Date.now(),
      });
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
