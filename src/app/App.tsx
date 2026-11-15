import { useTvNetworkServer } from "../lan/server";
import { useCatalogArtwork } from "../services/catalogArtwork";
import { sharedPosterUrls, usablePoster } from "../services/artwork";
import { useTmdbSync, withTmdb } from "../services/tmdbSync";
import { prefetchImages } from "../cache/images";
import { Icon } from "../components/Icon";
import { HomeHero } from "../components/HomeHero";
import { useShallow } from "zustand/react/shallow";
import { startManagement } from "../services/managementClient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { deferAutomaticCatalogRefresh } from "../performance/tasks";
import { closeDiagnosticSession, recordDiagnostic } from "../performance/sessionLog";
import { SettingsScreen } from "../screens/Settings";
import { LiveTV } from "../screens/LiveTV";
import { Catalog } from "../screens/Catalog";
import { Search } from "../screens/Search";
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
    settingsReady,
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
      settingsReady: s.settingsReady,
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
    [liveReturn, setLiveReturn] = useState<{ id: string }>(),
    [exit, setExit] = useState(false),
    [notice, setNotice] = useState(""),
    [loaded, setLoaded] = useState(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useTvNetworkServer(settingsReady && settings.tvNetworkEnabled);
  useCatalogArtwork(settingsReady && !catalogLoading && !busy && !playing, section);
  const tmdbStatus = useTmdbSync(loaded && !catalogLoading && !busy, settings.tmdbEnabled, settings.tmdbToken);
  const previous = useRef<HTMLElement | null>(null),
    liveRows = useRef<Media[]>([]),
    previousChannel = useRef<Media | null>(null),
    navRef = useRef<HTMLElement | null>(null);
  const sharedPosters = useMemo(() => sharedPosterUrls(items), [items]);
  const visible = useMemo(() => {
    const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id));
    return items.filter(
      (m) => enabled.has(m.sourceId) && !(m.kind === "live" && !m.url),
    ).map((item) => {
      const projected = withTmdb(item, settings.tmdbEnabled);
      if (projected.kind !== "movie" && projected.kind !== "series") return projected;
      const image = usablePoster(projected.image, projected.title, sharedPosters) ||
        usablePoster(item.image, item.title, sharedPosters);
      return image === projected.image ? projected : { ...projected, image };
    });
  }, [items, sources, settings.tmdbEnabled, sharedPosters]);
  const movies = useMemo(
      () => visible.filter((m) => m.kind === "movie"),
      [visible],
    ),
    series = useMemo(
      () => {
        const entries = visible.filter((m) => m.kind === "series");
        const episodeCovers = new Map<string, string>();
        for (const entry of entries) {
          if (entry.episode && entry.seriesId && entry.image &&
              !episodeCovers.has(entry.seriesId)) {
            episodeCovers.set(entry.seriesId, entry.image);
          }
        }
        return entries.map((entry) => {
          if (entry.episode || entry.image) return entry;
          const image = episodeCovers.get(entry.seriesId || entry.id);
          return image ? { ...entry, image } : entry;
        });
      },
      [visible],
    ),
    live = useMemo(() => visible.filter((m) => m.kind === "live"), [visible]),
    favorites = useMemo(() => visible.filter((m) => m.favorite), [visible]),
    continuing = useMemo(
      () =>
        visible
          .filter((m) => m.kind !== "live" && m.position && !m.watched)
          .sort((a, b) => (b.lastWatched || 0) - (a.lastWatched || 0))
          .slice(0, 12)
          .map((item) => {
            if (item.kind !== "series" || !item.episode) return item;
            const parent = series.find(
              (candidate) =>
                !candidate.episode &&
                candidate.sourceId === item.sourceId &&
                (item.seriesId
                  ? (candidate.seriesId || candidate.id) === item.seriesId
                  : candidate.title === item.series &&
                    candidate.category === item.category),
            );
            return { ...item, image: parent?.image };
          }),
      [visible, series],
    );
  const recentMovies = useMemo(
    () => [...movies].sort((a, b) => b.added - a.added).slice(0, 12),
    [movies],
  );
  useEffect(() => {
    if (!loaded || catalogLoading) return;
    const controller = new AbortController();
    const state = useStore.getState();
    const enabled = new Set(state.sources.filter((source) => source.enabled).map((source) => source.id));
    const covers = state.items
      .filter((item) => item.kind === "series" && !item.episode && enabled.has(item.sourceId))
      .sort((a, b) => b.added - a.added)
      .slice(0, 36)
      .flatMap((item) => item.image && /^https?:\/\//i.test(item.image) ? [item.image] : []);
    void prefetchImages(
      [...new Set(covers)],
      controller.signal,
      Math.min(state.settings.cacheMB * 0.25, 8) * 1048576,
    );
    return () => controller.abort();
  }, [loaded, catalogLoading]);
  const recentSeries = useMemo(
    () =>
      series
        .filter((m) => !m.episode)
        .sort((a, b) => b.added - a.added)
        .slice(0, 12),
    [series],
  );

  useEffect(() => {
    void (async () => {
      try {
        const source = await receiveProvisioning();
        await load();
        const current = useStore.getState();
        if (current.settings.restoreSection)
          setSection(current.settings.lastSection);
        const initial =
          source || current.sources.find((s) => s.enabled && !s.updated);
        if (!initial || current.items.length) setLoaded(true);
        if (initial) await refresh(initial);
        setLoaded(true);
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
        useStore.setState({ settingsReady: true });
        setNotice(
          "Não foi possível abrir a biblioteca local. Reinicie o aplicativo.",
        );
        setLoaded(true);
      }
    })();
  }, []);
  useEffect(() => startManagement(), []);
  useEffect(() => {
    if (!settingsReady) return;
    document.documentElement.dataset.appearanceReady = "true";
    document.documentElement.style.setProperty("--accent", settings.accent);
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.accent, settings.theme, settingsReady]);
  useEffect(() => {
    if (loaded) navRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [loaded]);
  useEffect(() => {
    const attempts = new Map<string, number>();
    const t = setInterval(() => {
      const state = useStore.getState();
      if (document.hidden || state.busy || state.catalogLoading) return;
      const source = state.sources.find(
        (s) =>
          s.enabled &&
          ((s.type !== "direct" &&
            (s.classificationVersion ?? 0) < 2 &&
            Date.now() - (attempts.get(s.id) || 0) > 300000) ||
            (s.interval > 0 &&
              Date.now() - (s.updated || 0) > s.interval * 3600000)),
      );
      if (source && !playingRef.current && !deferAutomaticCatalogRefresh(state.items.length)) {
        attempts.set(source.id, Date.now());
        void state.refresh(source);
      } else {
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
  const returnToLive = (id: string) => {
    setLiveReturn({ id });
    setPresentation("preview");
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".live-channel.is-playing")?.focus(),
    );
  };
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
        returnToLive(playing.item.id);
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
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => installRemote(() => backRef.current()), []);
  useEffect(() => {
    if (detail || exit)
      (
        document.querySelector<HTMLElement>(
          '[role="dialog"] [data-initial-focus]',
        ) || document.querySelector<HTMLElement>('[role="dialog"] button')
      )?.focus();
  }, [detail, exit]);
  const navigate = (name: string, tab = "Geral") => {
    if (playing && name !== "TV ao Vivo") stop();
    setDetail(null);
    setSection(name);
    setSettingsTab(tab);
    if (useStore.getState().settings.lastSection !== name)
      void configure({ lastSection: name });
  };
  const select = useCallback((m: Media) => {
    previous.current = document.activeElement as HTMLElement;
    setDetail(m);
  }, []);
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
  const upcomingEpisode = useMemo(() => {
    if (!playing || playing.item.kind !== "series" || !playing.item.episode)
      return;
    const rows = series
      .filter(
        (m) =>
          m.sourceId === playing.item.sourceId &&
          (m.seriesId && playing.item.seriesId
            ? m.seriesId === playing.item.seriesId
            : m.series === playing.item.series &&
              m.category === playing.item.category) &&
          m.episode &&
          m.url,
      )
      .sort(
        (a, b) =>
          (a.season || 0) - (b.season || 0) ||
          (a.episode || 0) - (b.episode || 0),
      );
    const index = rows.findIndex((m) => m.id === playing.item.id);
    return index >= 0 ? rows[index + 1] : undefined;
  }, [playing, series]);
  const nextEpisode = () => {
    if (upcomingEpisode) play(upcomingEpisode, 0);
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
  if (!loaded) {
    return (
      <div className="startup-screen" role="status">
        <strong>TOP PLAYER</strong>
        <span className="startup-spinner" aria-hidden="true" />
        <span>Carregando sua biblioteca…</span>
      </div>
    );
  }
  return (
    <div
      className={`shell ${["TV ao Vivo", "Filmes", "Séries", "Favoritos", "Pesquisar", "Configurações"].includes(section) ? "immersive-section" : ""} section-${section === "TV ao Vivo" ? "live" : "library"}`}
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
              aria-label={`${icon} ${name}`}
              title={name}
              aria-current={section === name ? "page" : undefined}
              className={section === name ? "selected" : ""}
              onClick={() => navigate(name)}
            >
              <span>
                <Icon name={icon} />
              </span>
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
                  <span>
                    <Icon name={icon} />
                  </span>
                  <strong>{name}</strong>
                  <small>{count}</small>
                </button>
              ))}
            </div>
            <HomeHero
              movies={movies}
              onSelect={select}
              onConnect={() => navigate("Configurações", "Listas IPTV")}
            />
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
            restoreChannel={liveReturn}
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
          <Search items={visible} onSelect={select} />
        )}
        {section === "Configurações" && (
          <SettingsScreen key={settingsTab} initialTab={settingsTab} tmdbStatus={tmdbStatus} />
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
        <Details sharedPosters={sharedPosters}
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
              returnToLive(playing.item.id);
            } else stop();
          }}
          onChannel={channel}
          onNext={nextEpisode}
          upcomingEpisode={upcomingEpisode}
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
                  if (app) {
                    recordDiagnostic("app-exit");
                    closeDiagnosticSession();
                    app.getCurrentApplication().exit();
                  }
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
