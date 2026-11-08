import { useEffect, useMemo, useRef, useState } from "react";
import { MediaCard } from "../components/MediaCard";
import type { Media } from "../models";

const filters = [
  ["all", "Tudo"],
  ["movie", "Filmes"],
  ["series", "Séries"],
] as const;

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function Search({
  items,
  onSelect,
}: {
  items: Media[];
  onSelect: (item: Media) => void;
}) {
  const [kind, setKind] = useState<(typeof filters)[number][0]>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(36);
  const more = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const term = normalize(query.trim());
    if (!term) return [];
    return items.filter(
      (item) =>
        (item.kind === "movie" || (item.kind === "series" && !item.episode)) &&
        (kind === "all" || item.kind === kind) &&
        normalize(item.title).includes(term),
    );
  }, [items, kind, query]);

  useEffect(() => {
    const target = more.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setLimit((count) => count + 36);
      }
    }, { rootMargin: "400px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [limit, results]);

  return (
    <section className="title-search">
      <div className="title-search-controls surface">
        <h1>Pesquisar</h1>
        <div className="actions" role="group" aria-label="Tipo de título">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => {
                setKind(value);
                setLimit(36);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          aria-label="Pesquisar por título"
          placeholder="Digite o nome de um filme ou série"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(36);
          }}
        />
      </div>
      <p role="status">
        {query.trim()
          ? results.length
            ? `${results.length.toLocaleString("pt-BR")} títulos encontrados`
            : "Nenhum título encontrado."
          : "Digite um título para começar a busca."}
      </p>
      {results.length > 0 && (
        <div className="cards">
          {results.slice(0, limit).map((item) => (
            <MediaCard key={item.id} item={item} onSelect={onSelect} />
          ))}
        </div>
      )}
      {limit < results.length && <div ref={more} aria-hidden="true" />}
    </section>
  );
}
