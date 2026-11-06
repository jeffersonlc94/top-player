import { Guide } from "../components/Guide";
import { useEffect, useMemo, useState } from "react";
import type { Media, Programme } from "../models";
import { categoriesFor } from "../models/catalog";
import { PosterImage } from "../components/PosterImage";
import { nowNext } from "../epg/xmltv";
export function LiveTV({
  items,
  epg,
  playingId,
  onPreview,
  onFullscreen,
  onRows,
  onFavorite,
}: {
  items: Media[];
  epg: Programme[];
  playingId?: string;
  onPreview: (m: Media) => void;
  onFullscreen: () => void;
  onRows: (rows: Media[]) => void;
  onFavorite: (m: Media) => void;
}) {
  const [guideVisible, setGuideVisible] = useState(false);
  const [category, setCategory] = useState("Todas"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [categoryPage, setCategoryPage] = useState(0),
    [selected, setSelected] = useState<Media>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const categories = useMemo(() => categoriesFor(items, "live"), [items]);
  const channels = useMemo(
    () =>
      items.filter(
        (m) =>
          m.kind === "live" &&
          (category === "Todas" || category === "★ Favoritos"
            ? category === "Todas" || m.favorite
            : m.category === category) &&
          (!query ||
            m.title
              .toLocaleLowerCase("pt-BR")
              .includes(query.toLocaleLowerCase("pt-BR"))),
      ),
    [items, category, query],
  );
  useEffect(() => {
    setPage(0);
  }, [category, query]);
  useEffect(() => onRows(channels), [channels]);
  const current = items.find((m) => m.id === playingId) || selected;
  const guide = current
    ? nowNext(
        epg.filter((p) => p.sourceId === current.sourceId),
        current.tvgId || "",
        now,
      )
    : ({} as ReturnType<typeof nowNext>);
  return (
    <>
      <div className="live-screen">
        <div className="live-categories surface">
          <h2>Categorias</h2>
          <button
            aria-pressed={category === "Todas"}
            onClick={() => setCategory("Todas")}
          >
            Todos os canais{" "}
            <b>{items.filter((m) => m.kind === "live").length}</b>
          </button>
          <button
            aria-pressed={category === "★ Favoritos"}
            onClick={() => setCategory("★ Favoritos")}
          >
            ★ Favoritos{" "}
            <b>{items.filter((m) => m.kind === "live" && m.favorite).length}</b>
          </button>
          <div className="live-scroll">
            {categories
              .slice(categoryPage * 40, (categoryPage + 1) * 40)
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
        </div>
        <div className="live-channels surface">
          <h2>{category}</h2>
          <input
            aria-label="Pesquisar canais"
            placeholder="Pesquisar canais…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="live-scroll">
            {channels.slice(page * 30, (page + 1) * 30).map((m, i) => {
              const p = nowNext(
                epg.filter((p) => p.sourceId === m.sourceId),
                m.tvgId || "",
                now,
              ).current;
              return (
                <button
                  key={m.id}
                  className={`live-channel ${playingId === m.id ? "is-playing" : ""}`}
                  onFocus={() => setSelected(m)}
                  onClick={() => {
                    setSelected(m);
                    if (playingId === m.id) onFullscreen();
                    else onPreview(m);
                  }}
                >
                  <span className="channel-number">{page * 30 + i + 1}</span>
                  <span className="channel-logo">
                    {m.image ? <PosterImage url={m.image} /> : <span>◉</span>}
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
            <button disabled={!page} onClick={() => setPage((p) => p - 1)}>
              ↑ Anteriores
            </button>
            <span>
              {page + 1}/{Math.max(1, Math.ceil(channels.length / 30))}
            </span>
            <button
              disabled={(page + 1) * 30 >= channels.length}
              onClick={() => setPage((p) => p + 1)}
            >
              Próximos ↓
            </button>
          </div>
        </div>
        <div className="live-right">
          <div id="live-preview-slot" className="live-preview-slot">
            {!playingId && (
              <div className="preview-empty">
                <span>▶</span>
                <h2>Sua TV ao vivo</h2>
                <p>Escolha um canal e pressione OK para iniciar a prévia.</p>
              </div>
            )}
          </div>
          <div className="live-program surface">
            <div className="actions">
              <h2>{current?.title || "Selecione um canal"}</h2>
              {current && (
                <button onClick={() => onFavorite(current)}>
                  {current.favorite ? "★ Favorito" : "☆ Favoritar"}
                </button>
              )}
            </div>
            <button onClick={() => setGuideVisible((v) => !v)}>
              {guideVisible ? "Ocultar guia" : "Abrir guia de programação"}
            </button>
            <p className="remote-hint">
              OK: prévia · OK novamente: tela cheia · Voltar: retorna aos canais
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
                <p>
                  {new Date(guide.current.start).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  —{" "}
                  {new Date(guide.current.end).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </>
            )}
            <p>A seguir · {guide.next?.title || "Programação indisponível"}</p>
            {current && (
              <button
                className="primary"
                onClick={() => {
                  if (current.id === playingId) onFullscreen();
                  else onPreview(current);
                }}
              >
                ▶{" "}
                {current.id === playingId
                  ? "Abrir tela cheia"
                  : "Reproduzir canal"}
              </button>
            )}
          </div>
        </div>
      </div>
      {guideVisible && (
        <Guide channels={channels} programmes={epg} onSelect={onPreview} />
      )}
    </>
  );
}
