import { flushSync } from "react-dom";
import { shortEpg } from "../epg/short";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Media, Programme } from "../models";
import { categoriesFor } from "../models/catalog";
import { PosterImage } from "../components/PosterImage";
import { Guide, GuideBoundary, guideClock } from "../components/Guide";
import { currentNext } from "../epg/association";
import { useVisibleEpg } from "../epg/repository";
import { useStore } from "../app/store";
import { SearchPad, focusSearchPad } from "../components/SearchPad";
import { titleMatcher } from "../models/searchText";
const clock = (time: number) =>
  new Date(time).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
export function LiveTV({
  items,
  playingId,
  restoreChannel,
  onPreview,
  onFullscreen,
  onRows,
  onFavorite,
  onDetails,
}: {
  items: Media[];
  playingId?: string;
  restoreChannel?: { id: string };
  onPreview: (m: Media) => void;
  onFullscreen: () => void;
  onRows: (rows: Media[]) => void;
  onFavorite: (m: Media) => void;
  onDetails?: (m: Media) => void;
}) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("live-navigation") || "{}");
    } catch {
      return {};
    }
  }, []);
  const [categoriesOpen, setCategoriesOpen] = useState(
      saved.categoriesOpen !== false,
    ),
    [category, setCategory] = useState<string>(saved.category || "Todas"),
    [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState<string>(saved.query || ""),
    [page, setPage] = useState<number>(saved.page || 0),
    [categoryQuery, setCategoryQuery] = useState(""),
    [selectedId, setSelectedId] = useState<string>(saved.selectedId || ""),
    [guideVisible, setGuideVisible] = useState(saved.mode === "guide"),
    [highlighted, setHighlighted] = useState<{
      media?: Media;
      programme?: Programme;
    }>({}),
    [day, setDay] = useState(""),
    [now, setNow] = useState(Date.now());
  const root = useRef<HTMLDivElement>(null);
  const listModeButton = useRef<HTMLButtonElement>(null);
  const guideModeButton = useRef<HTMLButtonElement>(null);
  const categoriesButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const shift = useStore((s) => s.settings.epgShift);
  const highlight = useCallback(
    (media: Media | undefined, programme: Programme | undefined) =>
      setHighlighted({ media, programme }),
    [],
  );
  const hints = useStore((s) => s.categoryHints);
  const categories = useMemo(() => {
    const map = new Map(categoriesFor(items, "live"));
    for (const h of hints)
      if (h.kind === "live" && !map.has(h.name)) map.set(h.name, 0);
    return [...map].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [items, hints]);
  const categoryIndex = useMemo(() => {
    const map = new Map<string, Media[]>();
    for (const m of items) {
      let group = map.get(m.category);
      if (!group) {
        group = [];
        map.set(m.category, group);
      }
      group.push(m);
    }
    return map;
  }, [items]);
  const channels = useMemo(
    () => {
      const matches = titleMatcher(query);
      return (category === "Todas" || category === "★ Favoritos"
        ? items
        : categoryIndex.get(category) || []
      ).filter(
        (m) =>
          m.kind === "live" &&
          (category === "Todas" || category === "★ Favoritos"
            ? category === "Todas" || m.favorite
            : m.category === category) &&
          matches(m.title),
      );
    },
    [items, categoryIndex, category, query],
  );
  const guideChannels = useMemo(
    () =>
      (category === "Todas" || category === "★ Favoritos"
        ? items
        : categoryIndex.get(category) || []
      ).filter(
        (m) => m.kind === "live" && (category !== "★ Favoritos" || m.favorite),
      ),
    [items, categoryIndex, category],
  );
  useLayoutEffect(() => {
    if (!guideVisible || !restoreChannel || guideChannels.some((m) => m.id === restoreChannel.id)) return;
    const channel = items.find((m) => m.id === restoreChannel.id);
    if (channel) setCategory(channel.category || "Todas");
  }, [restoreChannel]);
  const listWindow = useMemo(
    () => channels.slice(page * 30, (page + 1) * 30),
    [channels, page],
  );
  const listEpg = useVisibleEpg(
    guideVisible ? [] : listWindow,
    Math.floor(now / 1800000) * 1800000 - 3600000,
    Math.floor(now / 1800000) * 1800000 + 3 * 3600000,
    shift,
  );
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    onRows(guideVisible ? guideChannels : channels);
  }, [channels, guideChannels, guideVisible]);
  useEffect(() => {
    const timer = setTimeout(() => sessionStorage.setItem(
      "live-navigation",
      JSON.stringify({
        categoriesOpen,
        category,
        query,
        page,
        selectedId,
        mode: guideVisible ? "guide" : "list",
      }),
    ), 180);
    return () => clearTimeout(timer);
  }, [
    categoriesOpen,
    category,
    query,
    page,
    selectedId,
    guideVisible,
  ]);
  const openCategories = () => {
    setCategoriesOpen(true);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>('.live-categories [aria-pressed="true"]')
        ?.focus(),
    );
  };
  useEffect(() => {
    const back = (e: Event) => {
      if (guideVisible) {
        e.preventDefault();
        const guideCategory = root.current?.querySelector<HTMLElement>(
          '[aria-label="Categoria do guia"]',
        );
        if (guideCategory && document.activeElement !== guideCategory) {
          guideCategory.focus();
          return;
        }
        setGuideVisible(false);
        requestAnimationFrame(() =>
          root.current?.querySelector<HTMLElement>(".live-channel")?.focus(),
        );
        return;
      }
      if (searchOpen) {
        e.preventDefault();
        setSearchOpen(false);
        requestAnimationFrame(() =>
          Array.from(
            root.current?.querySelectorAll<HTMLElement>(".live-channel") || [],
          )
            .find((b) => b.dataset.mediaId === selectedId)
            ?.focus(),
        );
        return;
      }
      if (!categoriesOpen) {
        e.preventDefault();
        openCategories();
      }
    };
    document.addEventListener("top-player:back", back);
    return () => document.removeEventListener("top-player:back", back);
  }, [categoriesOpen, searchOpen, selectedId, guideVisible]);
  useEffect(() => {
    requestAnimationFrame(() => {
      if (categoriesOpen)
        root.current
          ?.querySelector<HTMLElement>('.live-categories [aria-pressed="true"]')
          ?.focus();
      else {
        const selected = Array.from(
          root.current?.querySelectorAll<HTMLElement>(".live-channel") || [],
        ).find((b) => b.dataset.mediaId === selectedId);
        (
          selected || root.current?.querySelector<HTMLElement>(".live-channel")
        )?.focus();
      }
    });
  }, []);
  const choose = (value: string) => {
    setCategory(value);
    setPage(0);
    setCategoriesOpen(false);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(".live-channel")?.focus(),
    );
  };
  const goToPage = (next: number) => {
    flushSync(() => setPage(next));
    root.current?.querySelector<HTMLElement>(".live-channel")?.focus();
  };
  const [programmeChannel, setProgrammeChannel] = useState(selectedId);
  useEffect(() => {
    const timer = setTimeout(() => setProgrammeChannel(selectedId), 120);
    return () => clearTimeout(timer);
  }, [selectedId]);
  const current = items.find((m) => m.id === playingId) ||
    items.find((m) => m.id === programmeChannel);
  const currentChannels = useMemo(() => current ? [current] : [], [current]);
  const currentEpg = useVisibleEpg(
    currentChannels,
    Math.floor(now / 3600000) * 3600000 - 86400000,
    Math.floor(now / 3600000) * 3600000 + 86400000,
    shift,
  );
  const programmes = current ? currentEpg.rows.get(current.id) || [] : [];
  const sources = useStore((s) => s.sources);
  useEffect(() => {
    if (!current || programmes.some((p) => p.end > Date.now())) return;
    const source = sources.find((s) => s.id === current.sourceId);
    if (!source) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void shortEpg(source, current).then((rows) => {
        if (cancelled || !rows.length) return;
        useStore.setState((state) => {
          const ids = new Set(rows.map((p) => p.id));
          return { epg: state.epg.filter((p) => !ids.has(p.id)).concat(rows) };
        });
      });
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [current?.id, programmes.length, sources]);
  const guide = currentNext(programmes, now);
  const dates = [
    ...new Set(
      programmes
        .filter((p) => p.end > now - 86400000)
        .map((p) => new Date(p.start).toLocaleDateString("sv-SE")),
    ),
  ]
    .sort()
    .slice(0, 7);
  const activeDay = dates.includes(day)
    ? day
    : dates.find((d) => d === new Date(now).toLocaleDateString("sv-SE")) ||
      dates[0];
  const rows = programmes.filter(
    (p) => new Date(p.start).toLocaleDateString("sv-SE") === activeDay,
  );
  return (
    <div className="live-workspace">
      <div className="live-mode-toolbar" onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        e.stopPropagation();
        (e.key === "ArrowRight" ? guideModeButton : listModeButton).current?.focus();
      }}>
        <button
          ref={listModeButton}
          aria-pressed={!guideVisible}
          onClick={() => setGuideVisible(false)}
        >
          Lista de Canais
        </button>
        <button
          ref={guideModeButton}
          aria-pressed={guideVisible}
          onClick={() => setGuideVisible(true)}
        >
          Guia de Programação
        </button>
      </div>
      <div
        ref={root}
        className={`live-screen live-two-stage ${guideVisible ? "live-mode-guide" : ""} ${categoriesOpen ? "live-step-categories" : "live-step-channels"}`}
      >
        <div className="live-left surface">
          {categoriesOpen ? (
            <div className="live-categories">
              <input
                aria-label="Pesquisar categorias"
                placeholder="Pesquisar categorias…"
                value={categoryQuery}
                onChange={(event) => setCategoryQuery(event.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" || e.nativeEvent.isComposing ||
                      ((window as Window & { tizen?: unknown }).tizen && !e.currentTarget.readOnly)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  listModeButton.current?.focus();
                }}
              />
              <div className="live-scroll">
                <button
                  aria-pressed={category === "Todas"}
                  onClick={() => choose("Todas")}
                >
                  Todos os canais <b>{items.length}</b>
                </button>
                <button
                  aria-pressed={category === "★ Favoritos"}
                  onClick={() => choose("★ Favoritos")}
                >
                  ★ Favoritos <b>{items.filter((m) => m.favorite).length}</b>
                </button>
                {categories
                  .filter(([name]) => titleMatcher(categoryQuery)(name))
                  .map(([name, count]) => (
                    <button
                      key={name}
                      aria-pressed={category === name}
                      onClick={() => choose(name)}
                    >
                      <span>{name}</span>
                      <b>{count || "…"}</b>
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="live-channels">
              <div className="live-list-heading" onKeyDown={(e) => {
                if (e.key !== "ArrowUp") return;
                e.preventDefault();
                e.stopPropagation();
                (e.target === searchButton.current ? guideModeButton : listModeButton).current?.focus();
              }}>
                <button ref={categoriesButton} onClick={openCategories}>☷ Categorias</button>
                <button
                  ref={searchButton}
                  aria-label="Pesquisar canais"
                  aria-expanded={searchOpen}
                  onClick={() => {
                    setSearchOpen((v) => !v);
                    requestAnimationFrame(() => focusSearchPad(root.current));
                  }}
                >
                  ⌕
                </button>
                <h1>{category === "Todas" ? "Todos os canais" : category}</h1>
                <b>{channels.length}</b>
              </div>
              {searchOpen && (
                <div className="live-search">
                  <input
                    data-search-field
                    aria-label="Pesquisar canais"
                    placeholder="Pesquisar canais…"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                  />
                  <SearchPad
                    value={query}
                    columns={12}
                    onChange={(value) => {
                      setQuery(value);
                      setPage(0);
                    }}
                    onExit={(direction) => {
                      if (direction === "up") searchButton.current?.focus();
                      if (direction === "down")
                        root.current?.querySelector<HTMLElement>(".live-channel")?.focus();
                    }}
                  />
                </div>
              )}
              <div className="live-scroll">
                {channels.slice(page * 30, (page + 1) * 30).map((m, i) => {
                  const p = currentNext(
                    listEpg.rows.get(m.id) || [],
                    now,
                  ).current;
                  return (
                    <button
                      key={m.id}
                      data-media-id={m.id}
                      data-restore-live-focus={selectedId === m.id ? "true" : undefined}
                      className={`live-channel ${playingId === m.id ? "is-playing" : ""}`}
                      onFocus={() => setSelectedId(m.id)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                          e.stopPropagation();
                          e.preventDefault();
                          const direction = e.key === "ArrowDown" ? 1 : -1;
                          const position = page * 30 + i + direction;
                          if (position < 0) {
                            if (!focusSearchPad(root.current)) categoriesButton.current?.focus();
                            return;
                          }
                          if (position >= channels.length) return;
                          const nextPage = Math.floor(position / 30);
                          if (nextPage !== page)
                            flushSync(() => setPage(nextPage));
                          (() => {
                            const button =
                              root.current?.querySelectorAll<HTMLElement>(
                                ".live-channel",
                              )[position % 30];
                            button?.focus();
                            button?.scrollIntoView({ block: "nearest" });
                          })();
                          return;
                        }
                        if (e.key === "ArrowLeft") {
                          e.stopPropagation();
                          e.preventDefault();
                          openCategories();
                        }
                      }}
                      onClick={() => {
                        setSelectedId(m.id);
                        if (playingId === m.id) onFullscreen();
                        else onPreview(m);
                      }}
                    >
                      <span className="channel-number">
                        {page * 30 + i + 1}
                      </span>
                      <span className="channel-logo">
                        {m.image ? (
                          <PosterImage url={m.image} />
                        ) : (
                          <span>◉</span>
                        )}
                      </span>
                      <span>
                        <strong>{m.title}</strong>
                        <small>{p?.title || "Programação indisponível"}</small>
                      </span>
                      {m.favorite && <span>★</span>}
                    </button>
                  );
                })}
              </div>
              <div className="actions live-pages">
                <button disabled={!page} onClick={() => goToPage(page - 1)}>
                  ↑ Anteriores
                </button>
                <span>
                  {page + 1}/{Math.max(1, Math.ceil(channels.length / 30))}
                </span>
                <button
                  disabled={(page + 1) * 30 >= channels.length}
                  onClick={() => goToPage(page + 1)}
                >
                  Próximos ↓
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="live-right">
          <div id="live-preview-slot" className="live-preview-slot">
            {!playingId && (
              <div className="preview-empty">
                <span>▶</span>
                <h2>TV ao vivo</h2>
                <p>Escolha uma categoria e um canal para iniciar a prévia.</p>
              </div>
            )}
          </div>
          <div className="live-program surface">
            {guideVisible ? (
              <div className="guide-selection-info">
                <span className="eyebrow">
                  {highlighted.media?.title || "Guia de Programação"}
                </span>
                <h2>
                  {highlighted.programme?.title ||
                    "Sem informações de programação"}
                </h2>
                {highlighted.programme && (
                  <>
                    <small>
                      {guideClock(highlighted.programme.start)} —{" "}
                      {guideClock(highlighted.programme.end)}
                      {highlighted.programme.genre
                        ? " · " + highlighted.programme.genre
                        : ""}
                    </small>
                    <p>
                      {highlighted.programme.description ||
                        "Sinopse não fornecida pela fonte."}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="actions">
                  <h2>{current?.title || "Seu guia de programação"}</h2>
                  {current && (
                    <button onClick={() => onFavorite(current)}>
                      {current.favorite ? "★ Favorito" : "☆ Favoritar"}
                    </button>
                  )}
                </div>
                <p className="remote-hint">
                  OK: prévia · OK novamente: tela cheia · Voltar: canais /
                  categorias
                </p>
                <h3>
                  Agora · {guide.current?.title || "Programação indisponível"}
                </h3>
                {guide.current && (
                  <>
                    <progress
                      max={guide.current.end - guide.current.start}
                      value={now - guide.current.start}
                    />
                    <small>
                      {clock(guide.current.start)} — {clock(guide.current.end)}
                    </small>
                  </>
                )}
                <p>
                  A seguir ·{" "}
                  {guide.next
                    ? `${clock(guide.next.start)} — ${clock(guide.next.end)} · ${guide.next.title}`
                    : "Programação indisponível"}
                </p>
                {current && !programmes.length && onDetails && (
                  <button onClick={() => onDetails(current)}>
                    Associar EPG ao canal
                  </button>
                )}
                <div className="epg-days">
                  {dates.map((date) => (
                    <button
                      key={date}
                      aria-pressed={date === activeDay}
                      onClick={() => setDay(date)}
                    >
                      {new Date(date + "T12:00:00").toLocaleDateString(
                        "pt-BR",
                        {
                          weekday: "short",
                          day: "2-digit",
                          month: "2-digit",
                        },
                      )}
                    </button>
                  ))}
                </div>
                <div className="epg-day-programmes">
                  {rows.map((p) => (
                    <div
                      className={
                        p.id === guide.current?.id ? "programme-current" : ""
                      }
                      key={p.id}
                    >
                      <time>
                        {clock(p.start)} — {clock(p.end)}
                      </time>
                      <strong>{p.title}</strong>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {guideVisible && (
          <GuideBoundary onBack={() => setGuideVisible(false)}>
            <Guide
              channels={guideChannels}
              restoreChannel={restoreChannel}
              categories={categories}
              category={category}
              onCategory={(value) => {
                setCategory(value);
                setPage(0);
              }}
              onSelect={(media) => {
                if (playingId === media.id) onFullscreen();
                else onPreview(media);
              }}
              onBack={() => setGuideVisible(false)}
              onHighlight={highlight}
            />
          </GuideBoundary>
        )}
      </div>
    </div>
  );
}
