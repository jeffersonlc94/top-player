import { useEffect } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { sourceMetadata, supportsMetadata } from "./metadata";
const pending = new Set<string>();
const attempted = new Map<string, number>();
/** Enrich only the visible page, two requests at a time. Never query the full library. */
export function useAutomaticMetadata(items: Media[], enabled = true) {
  const signature = items.map((m) => m.id).join("\n");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      const missingSeriesCover = (item: Media) =>
        item.kind === "series" && !item.image;
      const prioritized = [
        ...items.filter(missingSeriesCover),
        ...items.filter((item) => !missingSeriesCover(item)),
      ];
      const changes: { item: Media; changes: Partial<Media> }[] = [];
      for (let offset = 0; offset < prioritized.length && !cancelled; offset += 2) {
        await Promise.all(
          prioritized.slice(offset, offset + 2).map(async (item) => {
            const current = useStore.getState();
            const source = current.sources.find((s) => s.id === item.sourceId);
            if (
              item.kind === "live" ||
              item.kind === "unknown" ||
              !source ||
              !supportsMetadata(source) ||
              pending.has(item.id) ||
              (item.metadataSource === "provider" &&
                !!item.description &&
                !missingSeriesCover(item) &&
                Date.now() - (item.metadataChecked || 0) < 3600000) ||
              Date.now() - (attempted.get(item.id) || 0) < 300000
            )
              return;
            pending.add(item.id);
            attempted.set(item.id, Date.now());
            try {
              const metadata = await sourceMetadata(source, item);
              changes.push({
                item,
                changes: Object.fromEntries(
                  Object.entries(metadata).filter(([, v]) => v !== undefined),
                ),
              });
            } catch {
              /* Retry after five minutes; keep the existing image and details. */
            } finally {
              pending.delete(item.id);
            }
          }),
        );
        if (changes.length >= 12 || changes.some(({ item, changes }) =>
          missingSeriesCover(item) && !!changes.image,
        ))
          await useStore.getState().enrich(changes.splice(0));
        await new Promise((r) => setTimeout(r, 150));
      }
      if (changes.length) await useStore.getState().enrich(changes.splice(0));
    };
    const timer = setTimeout(() => void run().catch(() => {}), 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signature, enabled]);
}
