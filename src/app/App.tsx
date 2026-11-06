import {
  receiveProvisioning,
  provisioningReceipt,
} from "../services/provisioning";
import { PosterImage } from "../components/PosterImage";
import { Guide } from "../components/Guide";
import { Keyboard } from "../components/Keyboard";
import { useEffect, useRef, useState } from "react";
import { useStore } from "./store";
import { SettingsScreen } from "../screens/Settings";
import { Player } from "../screens/Player";
import { installRemote } from "../navigation/focus";
import type { Media } from "../models";
import { nowNext } from "../epg/xmltv";
import { episodes, movieInfo } from "../providers/XtreamProvider";
import { db } from "../database/db";
const sections = [
  "Início",
  "TV ao Vivo",
  "Filmes",
  "Séries",
  "Favoritos",
  "Pesquisar",
  "Configurações",
];
export function App() {
  const {
    items,
    sources,
    epg,
    load,
    patch,
    settings,
    configure,
    refresh,
    message,
    busy,
  } = useStore();
  const [guideVisible, setGuideVisible] = useState(false);
  const [section, setSection] = useState("Início"),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("Todas"),
    [sort, setSort] = useState("recent"),
    [page, setPage] = useState(0),
    [detail, setDetail] = useState<Media | null>(null),
    [playing, setPlaying] = useState<Media | null>(null),
    [exit, setExit] = useState(false),
    [notice, setNotice] = useState(""),
    [season, setSeason] = useState<number>(1);
  const previous = useRef<HTMLElement | null>(null),
    previousChannel = useRef<Media | null>(null);
  useEffect(() => {
    void (async () => {
      const provisioned = await receiveProvisioning();
      await load();
      const savedSettings = useStore.getState().settings;
      if (savedSettings.restoreSection) setSection(savedSettings.lastSection);
      const initialSource =
        provisioned ||
        useStore.getState().sources.find((s) => s.enabled && !s.updated);
      if (initialSource) await refresh(initialSource);
      if (provisioned) {
        const state = useStore.getState();
        await provisioningReceipt(import.meta.env.VITE_SETUP_URL, {
          phase: "imported",
          items: state.items.filter((m) => m.sourceId === provisioned.id)
            .length,
          programmes: state.epg.filter((p) => p.sourceId === provisioned.id)
            .length,
          result: state.message.startsWith("Falha") ? "source-error" : "ok",
        });
      }
    })();
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setSearch(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    setPage(0);
  }, [search, category, section, sort]);
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", settings.accent);
  }, [settings.accent]);
  const back = () => {
    if (playing) {
      setPlaying(null);
      return;
    }
    if (detail) {
      setDetail(null);
      return;
    }
    if (exit) {
      setExit(false);
      return;
    }
    if (section !== "Início") {
      setSection("Início");
      return;
    }
    setExit(true);
  };
  useEffect(() => installRemote(back), [playing, detail, exit, section]);
  useEffect(() => {
    if (playing || detail || exit) {
      document.querySelector<HTMLElement>('[role="dialog"] button')?.focus();
    } else previous.current?.focus();
  }, [playing, detail, exit]);
  useEffect(() => {
    document.querySelector<HTMLElement>("nav button")?.focus();
    const tick = setInterval(() => {
      if (document.hidden || useStore.getState().busy) return;
      const source = useStore
        .getState()
        .sources.find(
          (s) =>
            s.enabled &&
            s.interval > 0 &&
            Date.now() - (s.updated || 0) > s.interval * 3600000,
        );
      if (source) void refresh(source);
    }, 60000);
    return () => clearInterval(tick);
  }, []);
  const selectSection = (s: string) => {
    setSection(s);
    setCategory("Todas");
    void configure({ ...settings, lastSection: s });
  };
  const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id));
  const available = items.filter((m) => enabled.has(m.sourceId));
  let filtered = available
    .filter((m) =>
      section === "TV ao Vivo"
        ? m.kind === "live"
        : section === "Filmes"
          ? m.kind === "movie"
          : section === "Séries"
            ? m.kind === "series" && !m.episode
            : section === "Favoritos"
              ? m.favorite
              : true,
    )
    .filter(
      (m) =>
        (category === "Todas" || m.category === category) &&
        (!search ||
          m.title
            .toLocaleLowerCase("pt-BR")
            .includes(search.toLocaleLowerCase("pt-BR"))),
    );
  filtered.sort((a, b) =>
    sort === "alpha"
      ? a.title.localeCompare(b.title, "pt-BR")
      : b.added - a.added,
  );
  const cards = (rows: Media[]) => (
    <div className="cards">
      {rows.map((m) => (
        <button
          className={`card ${m.kind === "live" ? "channel" : ""}`}
          key={m.id}
          onClick={() => {
            previous.current = document.activeElement as HTMLElement;
            setSeason(m.season || 1);
            setDetail(m);
          }}
        >
          <div className="poster">
            {m.image ? (
              <PosterImage url={m.image} />
            ) : (
              <span className="monogram">
                {m.kind === "live" ? "◉" : m.title.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="badge">
              {m.favorite ? "★ " : ""}
              {m.kind === "live"
                ? "AO VIVO"
                : m.kind === "movie"
                  ? "FILME"
                  : "SÉRIE"}
            </span>
            {!!m.position && !!m.duration && (
              <progress max={m.duration} value={m.position} />
            )}
          </div>
          <strong>
            {m.series && m.episode
              ? `${m.series} · S${m.season} E${m.episode}`
              : m.title}
          </strong>
          <small>
            {m.category}
            {m.watched ? " · Assistido" : ""}
          </small>
          {m.kind === "live" && (
            <small>
              {nowNext(
                epg.filter((p) => p.sourceId === m.sourceId),
                m.tvgId || "",
              ).current?.title || "Programação indisponível"}
            </small>
          )}
        </button>
      ))}
    </div>
  );
  const start = (m: Media) => {
    if (!m.url) {
      setNotice(
        "O servidor não forneceu URL de reprodução. Cadastre um link documentado ou solicite ao fornecedor.",
      );
      return;
    }
    setPlaying(m);
  };
  const channel = (delta: number) => {
    const rows = available.filter((m) => m.kind === "live" && m.url);
    const index = rows.findIndex((m) => m.id === playing?.id);
    if (rows.length) {
      previousChannel.current = playing;
      setPlaying(rows[(index + delta + rows.length) % rows.length]);
    }
  };
  const nextEpisode = () => {
    if (!playing) return;
    const next = available
      .filter(
        (m) =>
          m.sourceId === playing.sourceId &&
          m.series === playing.series &&
          m.episode &&
          m.url,
      )
      .sort(
        (a, b) =>
          (a.season || 0) - (b.season || 0) ||
          (a.episode || 0) - (b.episode || 0),
      );
    const index = next.findIndex((m) => m.id === playing.id);
    if (index >= 0 && next[index + 1]) setPlaying(next[index + 1]);
    else setPlaying(null);
  };
  const related = detail
    ? available
        .filter(
          (m) =>
            m.sourceId === detail.sourceId &&
            m.series === (detail.series || detail.title) &&
            m.episode,
        )
        .sort(
          (a, b) =>
            (a.season || 0) - (b.season || 0) ||
            (a.episode || 0) - (b.episode || 0),
        )
    : [];
  const guide = detail
    ? nowNext(
        epg.filter((p) => p.sourceId === detail.sourceId),
        detail.tvgId || "",
      )
    : { current: undefined, next: undefined };
  return (
    <div className="shell">
      <Keyboard />
      <aside>
        <div className="brand">
          <span>▶</span> TOP<span>PLAYER</span>
        </div>
        <p className="brand-sub">SEU UNIVERSO EM PLAY</p>
        <nav>
          {sections.map((s, i) => (
            <button
              key={s}
              className={section === s ? "selected" : ""}
              onClick={() => selectSection(s)}
            >
              <span>{["⌂", "◉", "▣", "▤", "☆", "⌕", "⚙"][i]}</span>
              {s}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <i /> Biblioteca pessoal
          <small>
            {available.length} títulos ·{" "}
            {sources.filter((s) => s.enabled).length} fontes
          </small>
        </div>
      </aside>
      <main>
        {section === "Configurações" ? (
          <SettingsScreen />
        ) : (
          <>
            <div className="topline">
              <span>
                {section === "Início"
                  ? "BEM-VINDO AO SEU ESPAÇO"
                  : section.toUpperCase()}
              </span>
              <span>
                TOP PLAYER <b>TV</b>
              </span>
            </div>
            {section === "Início" && (
              <div className="hero">
                <div className="hero-orbit" />
                <span className="eyebrow">FEITO PARA SUA TELA GRANDE</span>
                <h1>
                  Seu conteúdo.
                  <br />
                  <em>O seu play.</em>
                </h1>
                <p>
                  Canais, filmes e séries reunidos em uma experiência que é sua.
                </p>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() =>
                      selectSection(
                        sources.length ? "TV ao Vivo" : "Configurações",
                      )
                    }
                  >
                    {sources.length
                      ? "Explorar canais"
                      : "＋ Conectar minha primeira fonte"}
                  </button>
                  <button onClick={() => selectSection("Favoritos")}>
                    ☆ Minha lista
                  </button>
                </div>
                <div className="hero-foot">
                  TV AO VIVO <span>•</span> FILMES <span>•</span> SÉRIES
                </div>
              </div>
            )}
            {section !== "Início" && <h1>{section}</h1>}
            {section === "Pesquisar" && (
              <label className="search">
                Encontre na sua biblioteca
                <input
                  autoFocus
                  placeholder="Pesquisar títulos…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
            {section === "Início" && (
              <>
                {available.some((m) => m.position && !m.watched) && (
                  <section>
                    <h2>Continuar assistindo</h2>
                    {cards(
                      available
                        .filter((m) => m.position && !m.watched)
                        .sort(
                          (a, b) => (b.lastWatched || 0) - (a.lastWatched || 0),
                        )
                        .slice(0, 8),
                    )}
                  </section>
                )}
                {available.some((m) => m.kind === "live" && m.favorite) && (
                  <section>
                    <h2>Seus canais favoritos</h2>
                    {cards(
                      available
                        .filter((m) => m.kind === "live" && m.favorite)
                        .slice(0, 8),
                    )}
                  </section>
                )}
              </>
            )}
            {section === "TV ao Vivo" && (
              <>
                <button onClick={() => setGuideVisible((v) => !v)}>
                  {guideVisible ? "Ocultar guia" : "Abrir guia de programação"}
                </button>
                {guideVisible && (
                  <Guide
                    channels={filtered}
                    programmes={epg}
                    onSelect={(m) => {
                      previous.current = document.activeElement as HTMLElement;
                      setDetail(m);
                    }}
                  />
                )}
              </>
            )}
            <div className="catalog-heading">
              <h2>
                {section === "Início"
                  ? "Sua biblioteca"
                  : `${filtered.length} títulos`}
              </h2>
              <div className="actions">
                <select
                  aria-label="Categoria"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option>Todas</option>
                  {[...new Set(available.map((m) => m.category))]
                    .sort()
                    .map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                </select>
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
            {filtered.length ? (
              cards(filtered.slice(page * 40, (page + 1) * 40))
            ) : (
              <div className="empty">
                <span>＋</span>
                <h2>
                  {sources.length
                    ? "Nenhum título nesta seleção"
                    : "Sua próxima sessão começa aqui"}
                </h2>
                <p>
                  {sources.length
                    ? "Atualize suas fontes ou altere os filtros."
                    : "Adicione uma playlist M3U, servidor IPTV ou link direto para organizar seu conteúdo."}
                </p>
                <button onClick={() => selectSection("Configurações")}>
                  Gerenciar fontes
                </button>
              </div>
            )}
            {filtered.length > 40 && (
              <div className="actions pagination">
                <button
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Anterior
                </button>
                <span>
                  Página {page + 1} de {Math.ceil(filtered.length / 40)}
                </span>
                <button
                  disabled={(page + 1) * 40 >= filtered.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Próxima →
                </button>
              </div>
            )}
          </>
        )}
        <footer role="status">
          {busy ? "◌ " : ""}
          {message ||
            "Reprodutor pessoal · Nenhum conteúdo fornecido pelo aplicativo"}
        </footer>
      </main>
      {detail && !playing && (
        <div className="modal-backdrop">
          <article className="modal" role="dialog" aria-label={detail.title}>
            <button className="close" onClick={() => setDetail(null)}>
              ← Voltar
            </button>
            <span className="eyebrow">{detail.category}</span>
            <h1>{detail.title}</h1>
            <p>{detail.description || "Sinopse não fornecida pela fonte."}</p>
            {detail.kind === "movie" &&
              sources.find((s) => s.id === detail.sourceId)?.type ===
                "xtream" && (
                <button
                  onClick={async () => {
                    try {
                      const source = sources.find(
                        (s) => s.id === detail.sourceId,
                      )!;
                      const changes = await movieInfo(source, detail);
                      await patch(detail, changes);
                      setDetail({ ...detail, ...changes });
                    } catch {
                      setNotice(
                        "Esta fonte não disponibilizou detalhes do filme.",
                      );
                    }
                  }}
                >
                  Atualizar detalhes do filme
                </button>
              )}
            <p>
              {detail.year}{" "}
              {detail.season
                ? `Temporada ${detail.season} · Episódio ${detail.episode}`
                : ""}
            </p>
            {detail.kind === "live" && (
              <div>
                <h3>{guide.current?.title || "Programação indisponível"}</h3>
                {guide.current && (
                  <>
                    <p>
                      {new Date(guide.current.start).toLocaleTimeString(
                        "pt-BR",
                      )}{" "}
                      —{" "}
                      {new Date(guide.current.end).toLocaleTimeString("pt-BR")}
                    </p>
                    <progress
                      max={guide.current.end - guide.current.start}
                      value={Date.now() - guide.current.start}
                    />
                  </>
                )}
                <p>
                  A seguir: {guide.next?.title || "Programação indisponível"}
                </p>
                <label>
                  Associar EPG
                  <select
                    value={detail.tvgId || ""}
                    onChange={(e) => {
                      void patch(detail, { tvgId: e.target.value });
                      setDetail({ ...detail, tvgId: e.target.value });
                    }}
                  >
                    <option value="">Sem associação</option>
                    {[
                      ...new Set(
                        epg
                          .filter((p) => p.sourceId === detail.sourceId)
                          .map((p) => p.channel),
                      ),
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div className="actions">
              {(detail.url || detail.kind !== "series") && (
                <button className="primary" onClick={() => start(detail)}>
                  {detail.position && !detail.watched
                    ? "Continuar"
                    : "▶ Assistir"}
                </button>
              )}
              <button
                onClick={() => {
                  void patch(detail, { favorite: !detail.favorite });
                  setDetail({ ...detail, favorite: !detail.favorite });
                }}
              >
                {detail.favorite ? "★ Remover favorito" : "☆ Favoritar"}
              </button>
              {detail.lastWatched && (
                <button
                  onClick={() => {
                    void patch(detail, {
                      position: 0,
                      lastWatched: undefined,
                      watched: false,
                    });
                    setDetail({
                      ...detail,
                      position: 0,
                      lastWatched: undefined,
                    });
                  }}
                >
                  Remover histórico
                </button>
              )}
              <button
                onClick={() => {
                  void patch(detail, { watched: !detail.watched });
                  setDetail({ ...detail, watched: !detail.watched });
                }}
              >
                {detail.watched ? "Marcar não assistido" : "Marcar assistido"}
              </button>
            </div>
            <label>
              Classificação
              <select
                value={detail.kind}
                onChange={(e) => {
                  const kind = e.target.value as Media["kind"];
                  void patch(detail, { kind });
                  setDetail({ ...detail, kind });
                }}
              >
                <option value="live">TV ao vivo</option>
                <option value="movie">Filme</option>
                <option value="series">Série</option>
              </select>
            </label>
            {detail.kind === "series" && !detail.episode && (
              <>
                <h2>Temporadas e episódios</h2>
                <button
                  onClick={async () => {
                    try {
                      const source = sources.find(
                        (s) => s.id === detail.sourceId,
                      );
                      if (source?.type === "xtream") {
                        const rows = await episodes(source, detail);
                        const old = new Map(items.map((m) => [m.id, m]));
                        await db.media.bulkPut(
                          rows.map((m) => ({
                            ...m,
                            favorite: old.get(m.id)?.favorite,
                            position: old.get(m.id)?.position,
                            watched: old.get(m.id)?.watched,
                            lastWatched: old.get(m.id)?.lastWatched,
                          })),
                        );
                        await load();
                        setSeason(rows[0]?.season || 1);
                      } else
                        setNotice(
                          "A fonte não fornece temporadas estruturadas.",
                        );
                    } catch {
                      setNotice("Não foi possível carregar episódios.");
                    }
                  }}
                >
                  Atualizar episódios
                </button>
                <select
                  aria-label="Temporada"
                  value={season}
                  onChange={(e) => setSeason(+e.target.value)}
                >
                  {[...new Set(related.map((m) => m.season))].map((s) => (
                    <option key={s} value={s}>
                      Temporada {s}
                    </option>
                  ))}
                </select>
                {related
                  .filter((m) => m.season === season)
                  .map((m) => (
                    <div className="episode" key={m.id}>
                      <button onClick={() => start(m)}>
                        {m.watched ? "✓ " : ""}E{m.episode} · {m.title}
                        {m.position ? " · Continuar" : ""}
                      </button>
                      <button onClick={() => patch(m, { watched: !m.watched })}>
                        {m.watched ? "Não assistido" : "Marcar assistido"}
                      </button>
                    </div>
                  ))}
              </>
            )}
            <p role="status">{notice}</p>
          </article>
        </div>
      )}
      {playing && (
        <Player
          item={playing}
          onClose={() => setPlaying(null)}
          onChannel={channel}
          onNext={nextEpisode}
        />
      )}{" "}
      {playing?.kind === "live" && previousChannel.current && (
        <button
          className="previous-channel"
          onClick={() => {
            const last = previousChannel.current;
            previousChannel.current = playing;
            setPlaying(last);
          }}
        >
          Canal anterior
        </button>
      )}
      {exit && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog">
            <h2>Sair do TOP PLAYER?</h2>
            <div className="actions">
              <button onClick={() => setExit(false)}>Continuar aqui</button>
              <button
                onClick={() => {
                  const app = (window as any).tizen?.application;
                  if (app) app.getCurrentApplication().exit();
                  else {
                    setExit(false);
                    setNotice("Feche a aba para sair do navegador.");
                  }
                }}
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
