import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { SearchPad, focusSearchPad } from "../components/SearchPad";
import { searchText, titleMatcher } from "../models/searchText";
import { MediaCard } from "../components/MediaCard";
import type { Media } from "../models";

const filters = [
  ["all", "Tudo"],
  ["movie", "Filmes"],
  ["series", "Séries"],
] as const;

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
  const searchInput = useRef<HTMLInputElement>(null);
  const searchControls = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | undefined>(undefined);
  // A tecla responde na hora; a filtragem do catálogo vem em seguida.
  const term = useDeferredValue(query);
  const updateQuery = (value: string) => {
    setQuery(value);
    setLimit(36);
  };
  const results = useMemo(() => {
    if (!searchText(term)) return [];
    const matches = titleMatcher(term);
    return items.filter(
      (item) =>
        (item.kind === "movie" || (item.kind === "series" && !item.episode)) &&
        (kind === "all" || item.kind === kind) &&
        matches(item.title),
    );
  }, [items, kind, term]);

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
  useEffect(() => {
    if (pendingFocus.current === undefined) return;
    const card = grid.current?.children[pendingFocus.current];
    if (card instanceof HTMLElement) {
      pendingFocus.current = undefined;
      card.focus({ preventScroll: true });
    }
  }, [limit]);

  return (
    <section className="title-search" onKeyDownCapture={(event) => {
      const target = event.target as HTMLElement;
      if (event.key === "ArrowDown" && searchControls.current?.contains(target) &&
          !target.closest(".search-pad")) {
        event.preventDefault();
        event.stopPropagation();
        focusSearchPad(event.currentTarget);
        return;
      }
      if (event.key === "ArrowUp" && target === searchInput.current) {
        event.preventDefault();
        event.stopPropagation();
        searchControls.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        return;
      }
      const cards = grid.current;
      if (event.key !== "ArrowDown" || limit >= results.length ||
          !cards || !(event.target instanceof HTMLElement) || event.target.parentElement !== cards) return;
      const columns = getComputedStyle(cards).gridTemplateColumns.trim().split(/\s+/).length;
      const index = Array.prototype.indexOf.call(cards.children, event.target);
      if (index + columns < cards.children.length) return;
      event.preventDefault();
      event.stopPropagation();
      pendingFocus.current = Math.min(index + columns, results.length - 1);
      setLimit((count) => count + 36);
    }}>
      <div ref={searchControls} className="title-search-controls surface">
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
          ref={searchInput}
          aria-label="Pesquisar por título"
          placeholder="Digite o nome de um filme ou série"
          value={query}
          data-search-field
          onChange={(event) => updateQuery(event.target.value)}
        />
        <SearchPad
          value={query}
          onChange={updateQuery}
          onExit={(direction) => {
            if (direction === "up")
              searchControls.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
            if (direction !== "right") return;
            const card = grid.current?.firstElementChild as HTMLElement | null;
            card?.focus();
            return !!card;
          }}
        />
      </div>
      <div className="title-search-results">
      <p role="status">
        {query.trim()
          ? results.length
            ? `${results.length.toLocaleString("pt-BR")} títulos encontrados`
            : "Nenhum título encontrado."
          : "Digite um título para começar a busca."}
      </p>
      {results.length > 0 && (
        <div ref={grid} className="cards">
          {results.slice(0, limit).map((item) => (
            <MediaCard key={item.id} item={item} onSelect={onSelect} />
          ))}
        </div>
      )}
      {limit < results.length && <div ref={more} aria-hidden="true" />}
      </div>
    </section>
  );
}
