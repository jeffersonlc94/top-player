import type { Media } from "../models";

// A URL reused for several distinct titles is usually a provider fallback.
export function sharedPosterUrls(items: Media[]) {
  const titlesByUrl = new Map<string, Set<string>>();
  const placeholders = new Set<string>();
  for (const item of items) {
    const { image, kind, episode, title } = item;
    if (!image || episode || (kind !== "movie" && kind !== "series") || placeholders.has(image))
      continue;
    let titles = titlesByUrl.get(image);
    if (!titles) titlesByUrl.set(image, titles = new Set());
    titles.add(title.trim().toLowerCase());
    if (titles.size >= 4) {
      placeholders.add(image);
      titlesByUrl.delete(image);
    }
  }
  return placeholders;
}

export function usablePoster(url: string | undefined, title: string, shared: ReadonlySet<string>) {
  if (!url || shared.has(url) || (/zumba/i.test(url) && !/zumba/i.test(title)))
    return undefined;
  return url;
}
