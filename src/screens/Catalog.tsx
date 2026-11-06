import { useEffect, useMemo, useState } from "react";
import type { Kind, Media } from "../models";
import { MediaCard } from "../components/MediaCard";
export function Catalog({
  title,
  items,
  onSelect,
  searchable = false,
}: {
  title: string;
  items: Media[];
  onSelect: (m: Media) => void;
  searchable?: boolean;
}) {
  const [category, setCategory] = useState("Todas"),
    [mode, setMode] = useState("all"),
    [sort, setSort] = useState("recent"),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [categoryPage, setCategoryPage] = useState(0),
    [kind, setKind] = useState<Kind | "all">("all");
  useEffect(() => {
    const t = setTimeout(() => setSearch(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  const scope = useMemo(
    () => (kind === "all" ? items : items.filter((m) => m.kind === kind)),
    [items, kind],
  );
  const base = useMemo(
    () =>
      scope.filter((m) =>
        mode === "continue"
          ? !!m.position && !m.watched
          : mode === "favorites"
            ? m.favorite
            : !(m.kind === "series" && m.episode),
      ),
    [scope, mode],
  );
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of base)
      counts.set(m.category, (counts.get(m.category) || 0) + 1);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [base]);
  const rows = useMemo(
    () =>
      base
        .filter(
          (m) =>
            (category === "Todas" || m.category === category) &&
            (!search ||
              m.title
                .toLocaleLowerCase("pt-BR")
                .includes(search.toLocaleLowerCase("pt-BR"))),
        )
        .sort((a, b) =>
          sort === "alpha"
            ? a.title.localeCompare(b.title, "pt-BR")
            : b.added - a.added,
        ),
    [base, category, search, sort],
  );
  useEffect(() => setPage(0), [category, search, mode, kind, sort]);
  useEffect(() => {
    setCategory("Todas");
    setCategoryPage(0);
  }, [title, kind]);
  return (
    <div className="catalog-screen">
      <aside className="catalog-categories">
        <h2>Biblioteca</h2>
        <button
          aria-pressed={mode === "all" && category === "Todas"}
          onClick={() => {
            setMode("all");
            setCategory("Todas");
          }}
        >
          Todos <b>{scope.filter((m) => !m.episode).length}</b>
        </button>
        <button
          aria-pressed={mode === "continue"}
          onClick={() => {
            setMode("continue");
            setCategory("Todas");
          }}
        >
          Continuar assistindo
        </button>
        <button
          aria-pressed={mode === "favorites"}
          onClick={() => {
            setMode("favorites");
            setCategory("Todas");
          }}
        >
          ★ Favoritos
        </button>
        <h3>Categorias</h3>
        <div className="category-scroll">
          {categories
            .slice(categoryPage * 50, (categoryPage + 1) * 50)
            .map(([name, count]) => (
              <button
                key={name}
                aria-pressed={category === name}
                onClick={() => setCategory(name)}
              >
                <span>{name}</span>
                <b>{count}</b>
              </button>
            ))}
        </div>
        {categories.length > 50 && (
          <div className="actions">
            <button
              disabled={!categoryPage}
              onClick={() => setCategoryPage((p) => p - 1)}
            >
              ↑
            </button>
            <button
              disabled={(categoryPage + 1) * 50 >= categories.length}
              onClick={() => setCategoryPage((p) => p + 1)}
            >
              ↓
            </button>
          </div>
        )}
      </aside>
      <div className="catalog-content">
        <div className="catalog-heading">
          <div>
            <span className="eyebrow">{title.toUpperCase()}</span>
            <h1>{category === "Todas" ? title : category}</h1>
            <p>{rows.length.toLocaleString("pt-BR")} títulos</p>
          </div>
          <div className="actions">
            {searchable && (
              <select
                aria-label="Tipo de conteúdo"
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind | "all")}
              >
                <option value="all">Todos os tipos</option>
                <option value="live">TV ao vivo</option>
                <option value="movie">Filmes</option>
                <option value="series">Séries</option>
              </select>
            )}
            <select
              aria-label="Ordenação"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">Adicionados recentemente</option>
              <option value="alpha">Ordem alfabética</option>
            </select>
          </div>
        </div>
        <label className="search-label">
          Pesquisar{title === "Pesquisar" ? " na biblioteca" : ""}
          <input
            aria-label="Pesquisar títulos"
            placeholder="Pesquisar títulos…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {rows.length ? (
          <div className="cards">
            {rows.slice(page * 40, (page + 1) * 40).map((m) => (
              <MediaCard key={m.id} item={m} onSelect={onSelect} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <h2>Nenhum título nesta seleção</h2>
            <p>Altere a categoria, a pesquisa ou atualize suas fontes.</p>
          </div>
        )}
        {rows.length > 40 && (
          <div className="actions pagination">
            <button disabled={!page} onClick={() => setPage((p) => p - 1)}>
              ← Anterior
            </button>
            <span>
              Página {page + 1} de {Math.ceil(rows.length / 40)}
            </span>
            <button
              disabled={(page + 1) * 40 >= rows.length}
              onClick={() => setPage((p) => p + 1)}
            >
              Próxima →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
