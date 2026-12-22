import { useWholeRows } from "../navigation/useWholeRows";
import { prefetchImages } from "../cache/images";
import { findSeriesArtwork } from "../services/catalogArtwork";
import { isTizenTv } from "../performance/tasks";
import { TVSelect } from "../components/TVSelect";
import { contentLocked, parentalFolder, useParentalAccess } from "../security/parental";
import { ParentalControl, type ParentalRequest } from "../components/ParentalControl";
import { useStore } from "../app/store";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Kind, Media } from "../models";
import { MediaCard } from "../components/MediaCard";
import { SearchPad, focusSearchPad } from "../components/SearchPad";
import { titleMatcher } from "../models/searchText";
const titleOrder = new Intl.Collator("pt-BR");
export function Catalog({
  title,
  items,
  prefetch,
  sharedPosters,
  onSelect,
  searchable = false,
  brand,
}: {
  title: string;
  items: Media[];
  prefetch: boolean;
  sharedPosters?: ReadonlySet<string>;
  onSelect: (m: Media) => void;
  searchable?: boolean;
  brand?: ReactNode;
}) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("catalog:" + title) || "{}");
    } catch {
      return {};
    }
  }, [title]);
  const showCategoriesButton = title !== "Filmes" && title !== "Séries";
  const [category, setCategory] = useState<string>(saved.category || "Todas"),
    [mode, setMode] = useState<string>(saved.mode || "all"),
    [sort, setSort] = useState<string>(saved.sort || "recent"),
    [query, setQuery] = useState<string>(saved.query || ""),
    [search, setSearch] = useState(query),
    [page, setPage] = useState<number>(saved.page || 0),
    [categoryPage, setCategoryPage] = useState<number>(saved.categoryPage || 0),
    [kind, setKind] = useState<Kind | "all">(saved.kind || "all"),
    [expanded, setExpanded] = useState(
      title === "Favoritos" || !showCategoriesButton || saved.expanded !== false,
    ),
    [searchOpen, setSearchOpen] = useState(
      title === "Pesquisar" || !!saved.query,
    );
  const root = useRef<HTMLDivElement>(null),
    searchTrigger = useRef<HTMLButtonElement>(null),
    searchBack = useRef<HTMLButtonElement>(null),
    lastCard = useRef<string>(saved.selected || ""),
    lastQuery = useRef(query);
  const [parentalRequest, setParentalRequest] = useState<ParentalRequest>();
  const parentalTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(query);
      if (query !== lastQuery.current) {
        setPage(0);
        lastQuery.current = query;
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    sessionStorage.setItem(
      "catalog:" + title,
      JSON.stringify({
        category,
        mode,
        sort,
        query,
        page,
        categoryPage,
        kind,
        expanded,
        selected: lastCard.current,
      }),
    );
  }, [
    title,
    category,
    mode,
    sort,
    query,
    page,
    categoryPage,
    kind,
    expanded,
  ]);
  useEffect(() => () => {
    try {
      const key = "catalog:" + title;
      const state = JSON.parse(sessionStorage.getItem(key) || "{}");
      sessionStorage.setItem(key, JSON.stringify({ ...state, selected: lastCard.current }));
    } catch {}
  }, [title]);
  const openCategories = () => {
    setExpanded(true);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>(
          '.catalog-categories [aria-pressed="true"]',
        )
        ?.focus(),
    );
  };
  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
    setSearch("");
    // O botão volta à lateral só depois que o teclado sai da tela.
    requestAnimationFrame(() => searchTrigger.current?.focus());
  };
  useEffect(() => {
    const back = (e: Event) => {
      if (searchOpen) {
        e.preventDefault();
        closeSearch();
      } else if (!expanded) {
        e.preventDefault();
        openCategories();
      }
    };
    document.addEventListener("top-player:back", back);
    return () => document.removeEventListener("top-player:back", back);
  }, [expanded, searchOpen]);
  useEffect(() => {
    requestAnimationFrame(() => {
      if (searchOpen) focusSearchPad(root.current);
      else if (expanded)
        root.current
          ?.querySelector<HTMLElement>(".catalog-categories button")
          ?.focus();
      else {
        const el = Array.from(
          root.current?.querySelectorAll<HTMLElement>(".card") || [],
        ).find((el) => el.dataset.mediaId === lastCard.current);
        el?.focus();
      }
    });
  }, []);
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
  const hints = useStore((s) => s.categoryHints);
  const parentalSettings = useStore((s) => s.settings);
  const rawItems = useStore((s) => s.items);
  const sources = useStore((s) => s.sources);
  const parentalUnlocked = useParentalAccess((s) => s.unlocked);
  const unlockedFolders = useParentalAccess((s) => s.folders);
  const lockedCategories = useMemo(() => {
    const blocked = new Map<string, Set<string>>();
    const enabled = new Set(sources.filter((source) => source.enabled).map((source) => source.id));
    const type = title === "Filmes" ? "movie" : title === "Séries" ? "series" : undefined;
    if (!type) return blocked;
    for (const item of rawItems) {
      if (item.kind !== type || item.episode || !enabled.has(item.sourceId) ||
          !contentLocked(item, parentalSettings, { unlocked: parentalUnlocked, folders: unlockedFolders })) continue;
      const folders = blocked.get(item.category) || new Set<string>();
      folders.add(parentalFolder(item));
      blocked.set(item.category, folders);
    }
    return blocked;
  }, [rawItems, sources, title, parentalSettings.parentalPin, parentalSettings.parentalEnabled, parentalSettings.parentalFolders, parentalUnlocked, unlockedFolders]);
  const catalogLoading = useStore((s) => s.catalogLoading);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of scope) {
      if (m.kind === "series" && m.episode) continue;
      counts.set(m.category, (counts.get(m.category) || 0) + 1);
    }
    const type =
      title === "Filmes" ? "movie" : title === "Séries" ? "series" : kind;
    for (const hint of hints)
      if (title !== "Favoritos" && hint.kind === type && !counts.has(hint.name))
        counts.set(hint.name, 0);
    for (const name of lockedCategories.keys())
      if (!counts.has(name)) counts.set(name, 0);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [scope, hints, title, kind, lockedCategories]);
  const categoryIndex = useMemo(() => {
    const map = new Map<string, Media[]>();
    for (const m of base) {
      let group = map.get(m.category);
      if (!group) {
        group = [];
        map.set(m.category, group);
      }
      group.push(m);
    }
    return map;
  }, [base]);
  const rows = useMemo(
    () => {
      const matches = titleMatcher(search);
      return (category === "Todas" ? base : categoryIndex.get(category) || [])
        .filter(
          (m) =>
            (category === "Todas" || m.category === category) &&
            matches(m.title),
        )
        .sort((a, b) =>
          sort === "alpha"
            ? titleOrder.compare(a.title, b.title)
            : mode === "continue"
              ? (b.lastWatched || 0) - (a.lastWatched || 0)
              : b.added - a.added,
        );
    },
    [base, categoryIndex, category, search, sort, mode],
  );
  useWholeRows(root, `${expanded}:${searchOpen}:${categoryPage}:${categories.length}`);
  const choose = (name: string, nextMode = "all") => {
    const folders = lockedCategories.get(name);
    if (folders?.size) {
      parentalTrigger.current = document.activeElement as HTMLElement;
      setParentalRequest({
        name, folders: [...folders],
        onUnlock: () => {
          setParentalRequest(undefined);
          selectCategory(name, nextMode);
        },
        onCancel: () => {
          setParentalRequest(undefined);
          parentalTrigger.current?.focus();
        },
      });
      return;
    }
    selectCategory(name, nextMode);
  };
  const selectCategory = (name: string, nextMode: string) => {
    setCategory(name);
    setMode(nextMode);
    setPage(0);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(".card")?.focus(),
    );
  };
  const searchButton = (
    <button
      ref={searchTrigger}
      aria-expanded={searchOpen}
      onClick={() => {
        if (searchOpen) {
          closeSearch();
          return;
        }
        setSearchOpen(true);
        requestAnimationFrame(() => focusSearchPad(root.current));
      }}
    >
      ⌕ Pesquisar
    </button>
  );
  const effectivePage = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / 36) - 1),
  );
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(".card")?.focus(),
    );
  };
  const continuous = !showCategoriesButton && !isTizenTv();
  const [visibleCount, setVisibleCount] = useState(36);
  const loadMore = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setVisibleCount(36);
  }, [category, mode, search, sort]);
  useEffect(() => {
    const target = loadMore.current;
    if (!continuous || !target || visibleCount >= rows.length) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          setVisibleCount((count) => Math.min(count + 36, rows.length));
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [continuous, visibleCount, rows.length, category, mode, search, sort]);
  const visibleStart = continuous ? 0 : effectivePage * 36;
  const visibleEnd = continuous ? visibleCount : (effectivePage + 1) * 36;
  const cards = useMemo(() => rows.slice(visibleStart, visibleEnd), [rows, visibleStart, visibleEnd]);
  const missing = useMemo(() => cards.filter((item) => !item.image && !item.episode), [cards]);
  const missingSignature = missing.map((item) => item.id).join("\n");
  const attempts = useRef(new Map<string, number>());
  useEffect(() => {
    if (!prefetch || title !== "Séries" || !missing.length || !root.current ||
        typeof IntersectionObserver !== "function") return;
    const controller = new AbortController();
    const pending = new Map<string, Media>();
    const byId = new Map(missing.map((item) => [item.id, item]));
    let working = false;
    let timer: ReturnType<typeof setTimeout>;
    const work = async () => {
      if (working || controller.signal.aborted || !pending.size) return;
      working = true;
      const batch = [...pending.values()].slice(0, 4);
      const state = useStore.getState();
      const changes: { item: Media; changes: Partial<Media>; artworkOnly: boolean }[] = [];
      try {
        const ids = new Set(batch.map((item) => item.id));
        const raw = new Map<string, Media>();
        for (const item of state.items)
          if (ids.has(item.id)) {
            raw.set(item.id, item);
            if (raw.size === ids.size) break;
          }
        for (const selected of batch) {
          if (controller.signal.aborted) return;
          if (!pending.delete(selected.id)) continue;
          if (Date.now() - (attempts.current.get(selected.id) || 0) < 120000) continue;
          const item = raw.get(selected.id);
          const source = state.sources.find((source) => source.id === item?.sourceId && source.enabled);
          if (!source || !item) continue;
          if (attempts.current.size >= 256) attempts.current.delete(attempts.current.keys().next().value!);
          attempts.current.set(item.id, Date.now());
          const metadata = await findSeriesArtwork(source, item, sharedPosters, controller.signal).catch(() => undefined);
          if (metadata?.image) changes.push({ item, changes: metadata, artworkOnly: true });
        }
        if (!controller.signal.aborted && changes.length) await state.enrich(changes);
      } finally {
        working = false;
        if (!controller.signal.aborted && pending.size) schedule();
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void work().catch(() => {}), 600);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.mediaId;
        const item = id && byId.get(id);
        if (!item) continue;
        if (entry.isIntersecting) pending.set(item.id, item);
        else pending.delete(item.id);
      }
      if (pending.size) schedule();
    });
    root.current.querySelectorAll<HTMLElement>(".card").forEach((card) => {
      if (card.dataset.mediaId && byId.has(card.dataset.mediaId)) observer.observe(card);
    });
    return () => {
      observer.disconnect();
      controller.abort();
      clearTimeout(timer);
    };
  }, [prefetch, title, missingSignature]);
  const artwork = useMemo(
    () => rows.slice(visibleEnd, visibleEnd + 4),
    [rows, visibleEnd],
  );
  const artworkSignature = artwork.map((m) => m.image || "").join("\n");
  useEffect(() => {
    if (!prefetch) return;
    const controller = new AbortController();
    const urls = [
      ...new Set(
        artwork
          .map((m) => m.image)
          .filter((url): url is string => !!url && /^https?:\/\//.test(url)),
      ),
    ];
    const timer = setTimeout(() => {
      void prefetchImages(urls, controller.signal,
        Math.min(useStore.getState().settings.cacheMB * 0.25, 8) * 1048576);
    }, 600);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [artworkSignature, prefetch]);
  useEffect(() => {
    const header = root.current?.querySelector<HTMLElement>(".catalog-header");
    if (!header || header.closest(".fixed-catalog-layout")) return;
    const previous = document.documentElement.style.scrollPaddingTop;
    const measure = () => {
      const height = header.getBoundingClientRect().height + 20;
      root.current?.style.setProperty("--catalog-header-height", height + "px");
      document.documentElement.style.scrollPaddingTop = height + "px";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    return () => {
      observer.disconnect();
      document.documentElement.style.scrollPaddingTop = previous;
    };
  }, []);
  return (
    <div
      ref={root}
      className={`catalog-screen ${expanded || searchOpen ? "categories-open" : "categories-closed"}`}
      onFocusCapture={(e) => {
        const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
        if (card) {
          lastCard.current = card.dataset.mediaId || "";
        }
      }}
      onKeyDown={(e) => {
        if (
          e.key === "ArrowLeft" &&
          (e.target as HTMLElement).closest(".card")
        ) {
          const cards = Array.from(
            root.current?.querySelectorAll(".card") || [],
          );
          const index = cards.indexOf(
            (e.target as HTMLElement).closest(".card")!,
          );
          const columns = getComputedStyle(
            root.current!.querySelector(".cards")!,
          ).gridTemplateColumns.split(" ").length;
          if (index % columns === 0) {
            e.preventDefault();
            e.stopPropagation();
            if (searchOpen) focusSearchPad(root.current);
            else openCategories();
          }
        }
      }}
    >
      {brand && <div className="topline catalog-brand">{brand}</div>}
      {searchOpen && (
        <aside className="catalog-categories catalog-search surface">
          <input
            data-search-field
            aria-label="Pesquisar títulos"
            placeholder="Pesquisar títulos…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button ref={searchBack} onClick={closeSearch}>← Categorias</button>
          <SearchPad
            value={query}
            onChange={setQuery}
            onExit={(direction) => {
              if (direction === "up") searchBack.current?.focus();
              if (direction !== "right") return;
              const card = root.current?.querySelector<HTMLElement>(".card");
              card?.focus();
              return !!card;
            }}
          />
        </aside>
      )}
      {expanded && !searchOpen && (
        <aside className={continuous ? "catalog-categories catalog-sidebar-full surface" : "catalog-categories surface"}>
          {showCategoriesButton ? <h2>Categorias</h2> : searchButton}
          <div className="category-scroll">
            {title === "Favoritos" && ([
              ["all", "Todos"], ["live", "TV ao vivo"], ["movie", "Filmes"], ["series", "Séries"],
            ] as const).map(([type, label]) => (
              <button key={type} aria-pressed={kind === type} onClick={() => {
                setKind(type);
                setCategory("Todas");
                setMode("all");
                setPage(0);
              }}>{label}<b>{items.filter((item) => !item.episode && (type === "all" || item.kind === type)).length}</b></button>
            ))}
            {(categoryPage === 0 && title !== "Favoritos" ? [
              ["Todas", "all", "Todos"],
              ["Todas", "continue", "Continuar assistindo"],
              ["Todas", "favorites", "★ Favoritos"],
            ] : []).map(([name, key, label]) => (
              <button
                key={key}
                aria-pressed={category === name && mode === key}
                onClick={() => choose(name, key)}
              >
                {label}
                {key === "all" && <b>{scope.filter((m) => !m.episode).length}</b>}
              </button>
            ))}
            {categories
              .slice(categoryPage * 40, (categoryPage + 1) * 40)
              .map(([name, count]) => (
                <button
                  key={name}
                  aria-pressed={category === name}
                  onClick={() => choose(name)}
                >
                  <span>{lockedCategories.has(name) && <span aria-label="Bloqueada">🔒 </span>}{name}</span>
                  <b>{count || "…"}</b>
                </button>
              ))}
          </div>
          {categories.length > 40 && (
            <div className="actions">
              <button
                aria-label="Categorias anteriores"
                disabled={!categoryPage}
                onClick={() => setCategoryPage((p) => p - 1)}
              >
                ↑
              </button>
              <button
                aria-label="Próximas categorias"
                disabled={(categoryPage + 1) * 40 >= categories.length}
                onClick={() => setCategoryPage((p) => p + 1)}
              >
                ↓
              </button>
            </div>
          )}
        </aside>
      )}
      <div className="catalog-content">
        <div className="catalog-header">
          <div className="catalog-toolbar">
            {showCategoriesButton && title !== "Favoritos" && (
              <button onClick={openCategories}>☷ Categorias</button>
            )}
            <div>
              {!brand && <span className="eyebrow">{title.toUpperCase()}</span>}
              <h1>
                  {title === "Favoritos" && category === "Todas"
                    ? kind === "all" ? "Favoritos" : "Favoritos · " + ({ live: "TV ao vivo", movie: "Filmes", series: "Séries", unknown: "Outros" }[kind])
                    : category === "Todas"
                  ? mode === "continue"
                    ? "Continuar assistindo"
                    : mode === "favorites"
                      ? "Favoritos"
                      : title
                  : category}
              </h1>
              <small>{rows.length.toLocaleString("pt-BR")} títulos</small>
            </div>
            <div className="actions">
              {showCategoriesButton && searchButton}
              {searchable && (
                <TVSelect
                  aria-label="Tipo de conteúdo"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as Kind | "all");
                    setCategory("Todas");
                    setPage(0);
                  }}
                >
                  <option value="all">Todos os tipos</option>
                  <option value="live">TV ao vivo</option>
                  <option value="movie">Filmes</option>
                  <option value="series">Séries</option>
                  <option value="unknown">Não identificados</option>
                </TVSelect>
              )}
              <TVSelect
                id="catalog-sort"
                aria-label="Ordenação"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(0);
                }}
              >
                <option value="recent">Mais recentes</option>
                <option value="alpha">A–Z</option>
              </TVSelect>
            </div>
          </div>
        </div>
        <div className="catalog-results">
          {rows.length ? (
            <div className="cards" data-continuous={continuous ? "" : undefined}>
              {cards.map((m) => (
                <MediaCard key={m.id} item={m} onSelect={onSelect} />
              ))}
            </div>
          ) : (
            <div className="empty">
              <h2>{catalogLoading ? "Carregando títulos…" : "Nenhum título nesta seleção"}</h2>
              {!catalogLoading && (
                <p>Altere a categoria, a pesquisa ou atualize suas fontes.</p>
              )}
            </div>
          )}
          {continuous && visibleCount < rows.length && (
            <div ref={loadMore} aria-hidden="true" />
          )}
          {!continuous && rows.length > 36 && (
            <div className="actions pagination">
              <button
                disabled={!effectivePage}
                onClick={() => changePage(effectivePage - 1)}
              >
                ← Anterior
              </button>
              <span>
                Página {effectivePage + 1} de {Math.ceil(rows.length / 36)}
              </span>
              <button
                disabled={(effectivePage + 1) * 36 >= rows.length}
                onClick={() => changePage(effectivePage + 1)}
              >
                Próxima →
              </button>
            </div>
          )}
          <p className="remote-hint">
            ← {searchOpen ? "Teclado" : "Categorias"} · OK Detalhes · Voltar Retornar
          </p>
        </div>
      </div>
      {parentalRequest && <ParentalControl request={parentalRequest} />}
    </div>
  );
}
