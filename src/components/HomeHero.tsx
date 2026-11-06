import { useAutomaticMetadata } from "../services/automaticMetadata";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Media } from "../models";
import { PosterImage } from "../components/PosterImage";
import { useStore } from "../app/store";
export function HomeHero({
  movies,
  onSelect,
  onConnect,
}: {
  movies: Media[];
  onSelect: (m: Media) => void;
  onConnect: () => void;
}) {
  const interval = useStore((s) => s.settings.homeHighlightsSeconds),
    patch = useStore((s) => s.patch);
  const root = useRef<HTMLDivElement>(null),
    seed = useRef(Date.now());
  const pool = useMemo(() => {
    const buckets: Media[][] = [[], [], [], []];
    for (const m of movies) {
      if (m.kind !== "movie") continue;
      const score =
        (m.image ? 1 : 0) + (m.banner ? 1 : 0) + (m.description ? 1 : 0);
      if (buckets[score].length < 24) buckets[score].push(m);
    }
    return [...buckets[3], ...buckets[2], ...buckets[1], ...buckets[0]].slice(
      0,
      24,
    );
  }, [movies]);
  const [selected, setSelected] = useState("");
  const featured =
    movies.find((m) => m.id === selected) ||
    pool[seed.current % Math.max(1, pool.length)];
  useEffect(() => {
    if (!selected && featured) setSelected(featured.id);
  }, [featured?.id, selected]);
  useAutomaticMetadata(featured ? [featured] : []);
  const advance = (direction: number) => {
    if (!pool.length) return;
    const index = pool.findIndex((m) => m.id === featured?.id);
    setSelected(pool[(index + direction + pool.length) % pool.length].id);
  };
  useEffect(() => {
    if (!interval || pool.length < 2) return;
    const t = setInterval(() => {
      if (document.hidden || root.current?.contains(document.activeElement))
        return;
      advance(1);
    }, interval * 1000);
    return () => clearInterval(t);
  }, [interval, pool, featured?.id]);
  return (
    <div ref={root} className="hero">
      {(featured?.banner || featured?.image) && (
        <div
          className={`hero-art ${featured.banner ? "hero-backdrop" : "hero-poster"}`}
        >
          <PosterImage url={featured.banner || featured.image || ""} />
        </div>
      )}
      <div className="hero-content">
        <span className="eyebrow">
          {featured
            ? "DESTAQUE DA SUA BIBLIOTECA"
            : "FEITO PARA SUA TELA GRANDE"}
        </span>
        <h1>
          {featured?.title || (
            <>
              Seu conteúdo.
              <br />
              <em>O seu play.</em>
            </>
          )}
        </h1>
        {featured?.year && <p>{featured.year}</p>}
        <p>
          {featured?.description ||
            (featured
              ? featured.metadataSource === "provider"
                ? "Sinopse indisponível na fonte."
                : "Carregando sinopse da fonte…"
              : "Canais, filmes e séries reunidos em uma experiência que é sua.")}
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => (featured ? onSelect(featured) : onConnect())}
          >
            {featured ? "▶ Ver detalhes" : "＋ Conectar minha primeira fonte"}
          </button>
          {featured && (
            <button
              onClick={() => patch(featured, { favorite: !featured.favorite })}
            >
              {featured.favorite
                ? "★ Remover favorito"
                : "☆ Adicionar aos favoritos"}
            </button>
          )}
          {pool.length > 1 && (
            <>
              <button
                aria-label="Destaque anterior"
                onClick={() => advance(-1)}
              >
                ←
              </button>
              <button aria-label="Próximo destaque" onClick={() => advance(1)}>
                →
              </button>
              <small>
                {pool.findIndex((m) => m.id === featured?.id) + 1}/{pool.length}
              </small>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
