import type { Media, Settings } from "../models";
import { searchMetadata, tmdbDetails } from "./metadata";
import { matchTmdbTitle } from "./metadataMatching";

/** Reuse the same match rules for on-demand and optional library-wide TMDB sync. */
export async function tmdbMetadata(
  item: Media,
  settings: Settings,
  signal: AbortSignal,
) {
  if (item.providerTmdbId && !item.episode)
    return tmdbDetails(item.providerTmdbId, item.kind === "series" ? "tv" : "movie", settings, signal);
  const results = await searchMetadata(item, settings, signal);
  const match = matchTmdbTitle(results, item);
  return match && tmdbDetails(match.id, match.type, settings, signal);
}
