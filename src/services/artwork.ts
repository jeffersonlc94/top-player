import type { Media } from "../models";

// A URL reused for several distinct titles is usually a provider fallback.
export function sharedPosterUrls(
  items: Iterable<Pick<Media, "image" | "kind" | "episode" | "title">>,
) {
  const titlesByUrl = new Map<string, Set<string>>();
  const placeholders = new Set<string>();
  for (const item of items) {
    const { image, kind, episode, title } = item;
    if (
      !image ||
      episode ||
      (kind !== "movie" && kind !== "series") ||
      placeholders.has(image)
    )
      continue;
    let titles = titlesByUrl.get(image);
    if (!titles) titlesByUrl.set(image, (titles = new Set()));
    titles.add(title.trim().toLowerCase());
    if (titles.size >= 4) {
      placeholders.add(image);
      titlesByUrl.delete(image);
    }
  }
  return placeholders;
}

export function usablePoster(
  url: string | undefined,
  title: string,
  shared?: ReadonlySet<string>,
) {
  if (!url || shared?.has(url) || (/zumba/i.test(url) && !/zumba/i.test(title)))
    return undefined;
  return url;
}

export function posterUrl(value: unknown, base: string) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /^(?:null|undefined|none|n\/a)$/i.test(value.trim())
  )
    return;
  try {
    const url = new URL(value.trim(), base);
    if (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {}
}
