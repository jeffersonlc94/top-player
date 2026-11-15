import { sharedPosterUrls, usablePoster } from "./artwork";
import {
  catalogPoster,
  metadataSourceFor,
  providerArtworkId,
  providerCatalogue,
  sourceMetadata,
} from "./metadata";
import { timeSlice } from "../performance/tasks";
import type { Media, Source } from "../models";

export async function findSeriesArtwork(
  source: Source,
  item: Media,
  knownGeneric: ReadonlySet<string> | undefined,
  signal: AbortSignal,
) {
  const bridge = metadataSourceFor(source);
  if (!bridge || item.kind !== "series" || item.episode) return;
  const catalogue = await providerCatalogue(bridge, "series", signal).catch(
    () => undefined,
  );
  signal.throwIfAborted();
  const image =
    catalogue &&
    catalogPoster(catalogue, source, item, knownGeneric || new Set());
  if (image) return { image, artworkChecked: Date.now() };
  const details = await sourceMetadata(source, item, knownGeneric, signal);
  return details.image
    ? { image: details.image, artworkChecked: Date.now() }
    : undefined;
}

/** Resolve artwork URLs during M3U import, without downloading images or title details. */
export async function completeCatalogArtwork(
  source: Source,
  items: Media[],
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  if (source.type !== "m3u") return;
  const bridge = metadataSourceFor(source);
  const generic = sharedPosterUrls(items);
  const cooperate = timeSlice();
  for (const kind of ["movie", "series"] as const) {
    const titles = items.filter((item) => item.kind === kind && !item.episode);
    if (!titles.some((item) => !usablePoster(item.image, item.title, generic)))
      continue;
    progress(
      kind === "movie"
        ? "Verificando capas dos filmes…"
        : "Verificando capas das séries…",
    );
    const catalogue = bridge
      ? await providerCatalogue(bridge, kind, signal).catch(() => undefined)
      : undefined;
    signal.throwIfAborted();
    for (const item of titles) {
      signal.throwIfAborted();
      const match = catalogue?.match(item, providerArtworkId(source, item));
      if (match) item.providerId = match.id;
      if (!usablePoster(item.image, item.title, generic))
        item.image = catalogue
          ? catalogPoster(catalogue, source, item, generic)
          : undefined;
      await cooperate();
    }
  }
  for (const item of items) {
    if (item.episode)
      item.image = usablePoster(item.image, item.series || item.title, generic);
    await cooperate();
  }
}
