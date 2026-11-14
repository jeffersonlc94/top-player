import { useEffect, useRef, useState } from "react";
import { useStore } from "../app/store";
import type { Media } from "../models";
import { searchMetadata, tmdbDetails } from "./metadata";
import { matchTmdbTitle } from "./metadataMatching";

export function withTmdb(item: Media, enabled: boolean): Media {
  if (!enabled || !item.tmdb || item.episode ||
      (item.kind !== "movie" && item.kind !== "series")) return item;
  const { id: _tmdbId, ...metadata } = item.tmdb;
  return {
    ...item,
    ...Object.fromEntries(Object.entries(metadata).filter(([, value]) =>
      Array.isArray(value) ? value.length > 0 : value != null && value !== "",
    )),
  };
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
      const activeSources = new Set(sources.filter((source) => source.enabled).map((source) => source.id));
      const queue = items.filter((item) =>
        activeSources.has(item.sourceId) && !item.episode && !item.tmdb?.id &&
        (item.kind === "movie" || item.kind === "series") &&
        !unmatched.current.has(item.id),
      ).sort((a, b) => Number(!!a.image) - Number(!!b.image) || b.added - a.added);
      for (const item of queue) {
        if (signal.aborted) return;
        setStatus("Sincronizando filmes e séries com o TMDB…");
        const timeout = setTimeout(() => {
          setStatus("O TMDB demorou a responder. Reative a sincronização para tentar novamente.");
          controller.abort();
        }, 25000);
        try {
          const results = await searchMetadata(item, settings, signal);
          const match = matchTmdbTitle(results, item);
          if (match) {
            const tmdb = await tmdbDetails(match.id, match.type, settings, signal);
            if (!signal.aborted)
              await useStore.getState().enrich([{ item, changes: { tmdb } }]);
          } else {
            unmatched.current.add(item.id);
          }
        } finally {
          clearTimeout(timeout);
        }
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
      if (!signal.aborted) setStatus("Sincronização concluída.");
    };
    void run().catch((error: unknown) => {
      if (!signal.aborted)
        setStatus(error instanceof TypeError
          ? "Não foi possível conectar ao TMDB."
          : error instanceof Error ? error.message : "A sincronização falhou.");
    });
    return () => controller.abort();
  }, [ready, enabled, token]);
  return status;
}
