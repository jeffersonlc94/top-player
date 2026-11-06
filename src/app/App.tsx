import { useShallow } from "zustand/react/shallow";
import { startManagement } from "../services/managementClient";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { SettingsScreen } from "../screens/Settings";
import { LiveTV } from "../screens/LiveTV";
import { Catalog } from "../screens/Catalog";
import { Details } from "../screens/Details";
import { Player } from "../screens/Player";
import { Keyboard } from "../components/Keyboard";
import { MediaCard } from "../components/MediaCard";
import { installRemote } from "../navigation/focus";
import {
  receiveProvisioning,
  provisioningReceipt,
} from "../services/provisioning";
import type { Media } from "../models";
const navigation = [
  ["⌂", "Início"],
  ["◉", "TV ao Vivo"],
  ["▣", "Filmes"],
  ["▤", "Séries"],
  ["☆", "Favoritos"],
  ["⌕", "Pesquisar"],
  ["⚙", "Configurações"],
];
export function App() {
  const {
    items,
    sources,
    settings,
    configure,
    load,
    refresh,
    patch,
    message,
    busy,
    catalogLoading,
  } = useStore(
    useShallow((s) => ({
      items: s.items,
      sources: s.sources,
      settings: s.settings,
      configure: s.configure,
      load: s.load,
      refresh: s.refresh,
      patch: s.patch,
      message: s.message,
      busy: s.busy,
      catalogLoading: s.catalogLoading,
    })),
  );
  const [section, setSection] = useState("Início"),
    [settingsTab, setSettingsTab] = useState("Geral"),
    [detail, setDetail] = useState<Media | null>(null),
    [playing, setPlaying] = useState<{ item: Media; startAt?: number } | null>(
      null,
    ),
    [presentation, setPresentation] = useState<"preview" | "fullscreen">(
      "fullscreen",
    ),
    [exit, setExit] = useState(false),
    [notice, setNotice] = useState(""),
    [loaded, setLoaded] = useState(false);
  const previous = useRef<HTMLElement | null>(null),
    liveRows = useRef<Media[]>([]),
    previousChannel = useRef<Media | null>(null),
    navRef = useRef<HTMLElement | null>(null);
  const visible = useMemo(() => {
    const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id));
    return items.filter((m) => enabled.has(m.sourceId));
  }, [items, sources]);
  const movies = useMemo(
      () => visible.filter((m) => m.kind === "movie"),
      [visible],
    ),
    series = useMemo(
      () => visible.filter((m) => m.kind === "series"),
      [visible],
    ),
    live = useMemo(() => visible.filter((m) => m.kind === "live"), [visible]),
    favorites = useMemo(() => visible.filter((m) => m.favorite), [visible]),
    continuing = useMemo(
      () =>
        visible
          .filter((m) => m.kind !== "live" && m.position && !m.watched)
          .sort((a, b) => (b.lastWatched || 0) - (a.lastWatched || 0))
          .slice(0, 12),
      [visible],
    );
  const recentMovies = useMemo(
    () => [...movies].sort((a, b) => b.added - a.added).slice(0, 12),
    [movies],
  );
  const recentSeries = useMemo(
    () =>
      series
        .filter((m) => !m.episode)
        .sort((a, b) => b.added - a.added)
        .slice(0, 12),
    [series],
  );
  const featured = movies.find((m) => m.image) || movies[0];
  useEffect(() => {
    void (async () => {
      try {
        const source = await receiveProvisioning();
        await load();
        setLoaded(true);
        const current = useStore.getState();
        if (current.settings.restoreSection)
          setSection(current.settings.lastSection);
        const initial =
          source || current.sources.find((s) => s.enabled && !s.updated);
        if (initial) await refresh(initial);
        if (source) {
          const state = useStore.getState();
          await provisioningReceipt(import.meta.env.VITE_SETUP_URL, {
            phase: "imported",
            items: state.items.filter((m) => m.sourceId === source.id).length,
            programmes: state.epg.filter((p) => p.sourceId === source.id)
              .length,
            result: state.message.startsWith("Falha") ? "source-error" : "ok",
          });
        }
      } catch {
        setNotice(
          "Não foi possível abrir a biblioteca local. Reinicie o aplicativo.",
        );
        setLoaded(true);
      }
    })();
  }, []);
  useEffect(() => {
    if (loaded) return startManagement();
  }, [loaded]);
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", settings.accent);
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.accent, settings.theme]);
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>("button")?.focus();
    const t = setInterval(() => {
      const state = useStore.getState();
      if (document.hidden || state.busy) return;
      const source = state.sources.find(
        (s) =>
          s.enabled &&
          s.interval > 0 &&
          Date.now() - (s.updated || 0) > s.interval * 3600000,
      );
      if (source) void state.refresh(source);
      else {
        const epgSource = state.sources.find(
          (s) =>
            s.enabled &&
            s.epg &&
            Date.now() - (s.epgUpdated || 0) > 4 * 3600000,
        );
        if (epgSource) void state.updateEpg(epgSource);
      }
    }, 60000);
    return () => clearInterval(t);
  }, []);
  const stop = () => setPlaying(null);
  const back = () => {
    if (exit) {
      setExit(false);
      return;
    }
    if (
      !detail &&
      !(playing && presentation === "fullscreen") &&
      !document.dispatchEvent(
        new CustomEvent("top-player:back", { cancelable: true }),
      )
    )
      return;
    if (playing) {
      if (playing.item.kind === "live" && presentation === "fullscreen") {
        setPresentation("preview");
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>(".live-channel.is-playing")
            ?.focus(),
        );
      } else stop();
      return;
    }
    if (detail) {
      setDetail(null);
      requestAnimationFrame(() => previous.current?.focus());
      return;
    }
    if (section !== "Início") {
      setSection("Início");
      return;
    }
    setExit(true);
  };
  useEffect(
    () => installRemote(back),
    [playing, presentation, detail, section, exit],
  );
  useEffect(() => {
    if (detail || exit)
      document.querySelector<HTMLElement>('[role="dialog"] button')?.focus();
  }, [detail, exit]);
  const navigate = (name: string, tab = "Geral") => {
    if (playing && name !== "TV ao Vivo") stop();
    setDetail(null);
    setSection(name);
    setSettingsTab(tab);
    void configure({ ...settings, lastSection: name });
  };
  const select = (m: Media) => {
    previous.current = document.activeElement as HTMLElement;
    setDetail(m);
  };
  const play = (m: Media, startAt?: number, preview = false) => {
    if (!m.url) {
      setNotice("A fonte não forneceu URL de reprodução.");
      return;
    }
    previous.current = document.activeElement as HTMLElement;
    setPresentation(preview ? "preview" : "fullscreen");
    setPlaying({ item: m, startAt });
  };
  const channel = (delta: number) => {
    const rows = liveRows.current.length ? liveRows.current : live;
    const idx = rows.findIndex((m) => m.id === playing?.item.id);
    if (rows.length) {
      previousChannel.current = playing?.item || null;
      play(
        rows[(idx + delta + rows.length) % rows.length],
        undefined,
        presentation === "preview",
      );
    }
  };
  const nextEpisode = () => {
    if (!playing) return;
    const rows = series
      .filter(
        (m) =>
          m.sourceId === playing.item.sourceId &&
          m.series === playing.item.series &&
          m.episode &&
          m.url,
      )
      .sort(
        (a, b) =>
          (a.season || 0) - (b.season || 0) ||
          (a.episode || 0) - (b.episode || 0),
      );
    const index = rows.findIndex((m) => m.id === playing.item.id);
    if (index >= 0 && rows[index + 1]) play(rows[index + 1], 0);
    else stop();
  };
  const row = (title: string, rows: Media[]) =>
    rows.length ? (
      <section className="home-row">
        <h2>{title}</h2>
        <div className="horizontal-cards">
          {rows.slice(0, 12).map((m) => (
            <MediaCard key={m.id} item={m} onSelect={select} />
          ))}
        </div>
      </section>
    ) : null;
  return (
    <div
      className={`shell ${["TV ao Vivo", "Filmes", "Séries", "Favoritos", "Pesquisar"].includes(section) ? "immersive-section" : ""} section-${section === "TV ao Vivo" ? "live" : "library"}`}
    >
      <Keyboard />
      <aside className="app-sidebar">
        <div className="brand">
          <span>▶</span> TOP<span>PLAYER</span>
        </div>
        <p className="brand-sub">SEU UNIVERSO EM PLAY</p>
        <nav ref={navRef} aria-label="Navegação principal">
          {navigation.map(([icon, name]) => (
            <button
              key={name}
              aria-current={section === name ? "page" : undefined}
              className={section === name ? "selected" : ""}
              onClick={() => navigate(name)}
            >
              <span>{icon}</span>
              {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <i /> Biblioteca pessoal
          <small>
            {visible.length.toLocaleString("pt-BR")} registros ·{" "}
            {sources.filter((s) => s.enabled).length} fontes
          </small>
        </div>
      </aside>
      <main className={section === "Início" ? "home-main" : undefined}>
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
        {!loaded && !items.length && (
          <p role="status" className="startup-status">
            Carregando sua biblioteca local…
          </p>
        )}
        {section === "Início" && (
          <>
            <div className="home-shortcuts">
              {[
                [
                  "◉",
                  "TV ao Vivo",
                  `${live.length.toLocaleString("pt-BR")} canais`,
                ],
                [
                  "▣",
                  "Filmes",
                  `${movies.length.toLocaleString("pt-BR")} filmes`,
                ],
                [
                  "▤",
                  "Séries",
                  `${series.filter((m) => !m.episode).length.toLocaleString("pt-BR")} séries`,
                ],
                ["⚙", "Configurações", "Do seu jeito"],
              ].map(([icon, name, count]) => (
                <button key={name} onClick={() => navigate(name)}>
                  <span>{icon}</span>
                  <strong>{name}</strong>
                  <small>{count}</small>
                </button>
              ))}
            </div>
            <div className="hero">
              {featured?.image && (
                <img
                  className="hero-art"
                  src={featured.banner || featured.image}
                  alt=""
                />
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
                <p>
                  {featured?.description ||
                    "Canais, filmes e séries reunidos em uma experiência que é sua."}
                </p>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() =>
                      featured
                        ? select(featured)
                        : navigate("Configurações", "Listas IPTV")
                    }
                  >
                    {featured
                      ? "▶ Ver detalhes"
                      : "＋ Conectar minha primeira fonte"}
                  </button>
                  <button onClick={() => navigate("Favoritos")}>
                    ☆ Minha lista
                  </button>
                </div>
              </div>
            </div>
            {row("Continuar assistindo", continuing)}
            {row(
              "Seus canais favoritos",
              live.filter((m) => m.favorite),
            )}
            {row("Filmes adicionados recentemente", recentMovies)}
            {row("Séries adicionadas recentemente", recentSeries)}
            {!visible.length && loaded && (
              <div className="empty">
                <h2>Sua próxima sessão começa aqui</h2>
                <p>Adicione suas listas para organizar sua biblioteca.</p>
                <button
                  onClick={() => navigate("Configurações", "Listas IPTV")}
                >
                  Gerenciar fontes
                </button>
              </div>
            )}
          </>
        )}
        {section === "TV ao Vivo" && (
          <LiveTV
            onDetails={(m) => {
              stop();
              select(m);
            }}
            items={live}
            epg={useStore.getState().epg}
            playingId={
              playing?.item.kind === "live" ? playing.item.id : undefined
            }
            onPreview={(m) => play(m, undefined, true)}
            onFullscreen={() => setPresentation("fullscreen")}
            onRows={(rows) => {
              liveRows.current = rows;
            }}
            onFavorite={(m) => patch(m, { favorite: !m.favorite })}
          />
        )}
        {section === "Filmes" && (
          <Catalog
            key="movies"
            title="Filmes"
            items={movies}
            onSelect={select}
          />
        )}
        {section === "Séries" && (
          <Catalog
            key="series"
            title="Séries"
            items={series}
            onSelect={select}
          />
        )}
        {section === "Favoritos" && (
          <Catalog
            key="favorites"
            title="Favoritos"
            items={favorites}
            onSelect={select}
            searchable
          />
        )}
        {section === "Pesquisar" && (
          <Catalog
            key="search"
            title="Pesquisar"
            items={visible}
            onSelect={select}
            searchable
          />
        )}
        {section === "Configurações" && (
          <SettingsScreen key={settingsTab} initialTab={settingsTab} />
        )}
        <footer role="status">
          {busy || catalogLoading ? "◌ " : ""}
          {notice ||
            (catalogLoading
              ? `Carregando biblioteca · ${items.length.toLocaleString("pt-BR")} registros disponíveis`
              : message) ||
            "Reprodutor pessoal · Seu conteúdo, sua experiência"}
        </footer>
      </main>
      {detail && !playing && (
        <Details
          item={detail}
          onClose={() => {
            setDetail(null);
            requestAnimationFrame(() => previous.current?.focus());
          }}
          onPlay={(m, start) => play(m, start)}
        />
      )}
      {playing && (
        <Player
          item={playing.item}
          startAt={playing.startAt}
          presentation={presentation}
          onFullscreen={() => setPresentation("fullscreen")}
          onClose={() => {
            if (playing.item.kind === "live" && presentation === "fullscreen") {
              setPresentation("preview");
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLElement>(".live-channel.is-playing")
                  ?.focus(),
              );
            } else stop();
          }}
          onChannel={channel}
          onNext={nextEpisode}
        />
      )}
      {playing?.item.kind === "live" &&
        presentation === "fullscreen" &&
        previousChannel.current && (
          <button
            className="previous-channel"
            onClick={() => {
              const m = previousChannel.current!;
              previousChannel.current = playing.item;
              play(m);
            }}
          >
            Canal anterior
          </button>
        )}
      {exit && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-label="Sair">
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
