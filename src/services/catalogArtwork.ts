import { useEffect } from "react";
import { useStore } from "../app/store";
import { xtream } from "../providers/XtreamProvider";
import { supportsMetadata } from "./metadata";
import { exactMetadataMatch, normalized } from "./metadataMatching";
import type { Media } from "../models";

/** One provider catalogue per kind, instead of one request per cover. */
export function useCatalogArtwork(ready: boolean, section: string) {
  const catalogLoading = useStore((s) => s.catalogLoading);
  useEffect(() => {
    if (!ready || !["Séries", "Filmes"].includes(section)) return;
    let stopped = false;
    const run = async () => {
      const state = useStore.getState();
      for (const source of state.sources.filter(
        (s) => s.enabled && supportsMetadata(s),
      )) {
        const bridge =
          source.type === "xtream"
            ? source
            : { ...source, url: new URL("./", source.url).href };
        for (const kind of [
          section === "Séries" ? "series" : "movie",
        ] as const) {
          if (stopped) return;
          const items = useStore
            .getState()
            .items.filter(
              (m) =>
                m.sourceId === source.id &&
                m.kind === kind &&
                !m.episode &&
                m.metadataSource !== "tmdb" &&
                Date.now() - (m.artworkChecked || 0) > 86400000,
            );
          if (
            !items.some((m) => Date.now() - (m.artworkChecked || 0) > 86400000)
          )
            continue;
          try {
            const rows = await xtream(
              bridge,
              kind === "series" ? "get_series" : "get_vod_streams",
            );
            if (!Array.isArray(rows) || stopped) continue;
            const index = new Map<string, any[]>();
            for (const row of rows) {
              const key = normalized(String(row.name || ""));
              const list = index.get(key) || [];
              list.push(row);
              index.set(key, list);
            }
            let changes: { item: Media; changes: Partial<Media> }[] = [];
            for (let i = 0; i < items.length && !stopped; i++) {
              const item = items[i];
              const match = exactMetadataMatch(
                index.get(normalized(item.series || item.title)) || [],
                item,
              );
              const image =
                match?.cover || match?.stream_icon || match?.movie_image;
              if (typeof image === "string" && /^https?:\/\//.test(image)) {
                changes.push({
                  item,
                  changes: {
                    image,
                    artworkChecked: Date.now(),
                    ...(typeof match.plot === "string" && match.plot
                      ? { description: match.plot }
                      : {}),
                  },
                });
              }
              if (changes.length >= 500) {
                await useStore.getState().enrich(changes);
                changes = [];
              }
              if (i % 200 === 0) await new Promise((r) => setTimeout(r, 20));
            }
            if (changes.length) await useStore.getState().enrich(changes);
          } catch {
            /* Per-title metadata and the saved catalogue remain available. */
          }
        }
      }
    };
    const timer = setTimeout(() => void run().catch(() => {}), 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ready, section, catalogLoading]);
}
