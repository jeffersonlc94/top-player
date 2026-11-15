import { useEffect, useRef, useState } from "react";
import { useStore } from "../app/store";
import type { Media } from "../models";
import { searchMetadata, tmdbDetails } from "./metadata";
import { matchTmdbTitle } from "./metadataMatching";

const projections = new WeakMap<Media, Media>();
export function withTmdb(item: Media, enabled: boolean): Media {
  if (
    !enabled ||
    !item.tmdb ||
    item.episode ||
    (item.kind !== "movie" && item.kind !== "series")
  )
    return item;
  const cached = projections.get(item);
  if (cached) return cached;
  const { id: _tmdbId, ...metadata } = item.tmdb;
  const result = {
    ...item,
    ...Object.fromEntries(
      Object.entries(metadata).filter(([, value]) =>
        Array.isArray(value) ? value.length > 0 : value != null && value !== "",
      ),
    ),
  };
  projections.set(item, result);
  return result;
}

export function useTmdbSync(ready: boolean, enabled: boolean, token: string) {
  const [status, setStatus] = useState("");
  const unmatched = useRef(new Set<string>());
  useEffect(() => {
    unmatched.current.clear();
  }, [token, enabled]);
  useEffect(() => {
    setStatus("");
    if (!ready || !enabled) return;
    if (!token.trim()) {
      setStatus("Informe o token de leitura para sincronizar.");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const run = async () => {
      const { items, sources, settings } = useStore.getState();
      const activeSources = new Set(
        sources.filter((source) => source.enabled).map((source) => source.id),
      );
      const queue = items
        .filter(
          (item) =>
            activeSources.has(item.sourceId) &&
            !item.episode &&
            !item.tmdb?.id &&
            (item.kind === "movie" || item.kind === "series") &&
            !unmatched.current.has(item.id),
        )
        .sort(
          (a, b) => Number(!!a.image) - Number(!!b.image) || b.added - a.added,
        );
      const changes: { item: Media; changes: Partial<Media> }[] = [];
      if (queue.length) setStatus("Sincronizando filmes e séries com o TMDB…");
      let lastPublish = Date.now();
      try {
        for (const item of queue) {
          if (signal.aborted) return;
          const timeout = setTimeout(() => {
            setStatus(
              "O TMDB demorou a responder. Reative a sincronização para tentar novamente.",
            );
            controller.abort();
          }, 25000);
          try {
            const results = await searchMetadata(item, settings, signal);
            const match = matchTmdbTitle(results, item);
            if (match) {
              const tmdb = await tmdbDetails(
                match.id,
                match.type,
                settings,
                signal,
              );
              if (!signal.aborted) changes.push({ item, changes: { tmdb } });
            } else {
              unmatched.current.add(item.id);
            }
          } finally {
            clearTimeout(timeout);
          }
          if (
            changes.length &&
            (changes.length >= 12 || Date.now() - lastPublish >= 8000)
          ) {
            await useStore.getState().enrich(changes.splice(0));
            lastPublish = Date.now();
          }
          await new Promise((resolve) => setTimeout(resolve, 750));
        }
      } finally {
        if (changes.length && !signal.aborted)
          await useStore.getState().enrich(changes);
      }
      if (!signal.aborted) setStatus("Sincronização concluída.");
    };
    void run().catch((error: unknown) => {
      if (!signal.aborted)
        setStatus(
          error instanceof TypeError
            ? "Não foi possível conectar ao TMDB."
            : error instanceof Error
              ? error.message
              : "A sincronização falhou.",
        );
    });
    return () => controller.abort();
  }, [ready, enabled, token]);
  return status;
}
