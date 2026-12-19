import { sortChannels } from "../models/channelOrder";
import { useTvNetworkServer } from "../lan/server";
import { sharedPosterUrls, usablePoster } from "../services/artwork";
import { useTmdbSync, withTmdb } from "../services/tmdbSync";
import { Icon } from "../components/Icon";
import { HomeHero } from "../components/HomeHero";
import { HeaderClock } from "../components/HeaderClock";
import { ParentalControl } from "../components/ParentalControl";
import { contentLocked, useParentalAccess } from "../security/parental";
import { refreshSourceExpirations } from "../services/sourceExpiration";
import { useShallow } from "zustand/react/shallow";
import { startManagement } from "../services/managementClient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { closeDiagnosticSession, recordDiagnostic } from "../performance/sessionLog";
import { SettingsScreen } from "../screens/Settings";
import { LiveTV } from "../screens/LiveTV";
import { Catalog } from "../screens/Catalog";
import { Search } from "../screens/Search";
import { Details } from "../screens/Details";
import { Player } from "../screens/Player";
import { Keyboard } from "../components/Keyboard";
import { MediaCard } from "../components/MediaCard";
import { PausePosterLoading } from "../components/PosterImage";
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
    catalogUpdating,
    catalogStage,
    catalogProgress,
    firstImport,
    failedImport,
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
      catalogUpdating: s.catalogUpdating,
      catalogStage: s.catalogStage,
      catalogProgress: s.catalogProgress,
      firstImport: s.firstImport,
      failedImport: s.failedImport,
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
    [loaded, setLoaded] = useState(false),
    [bootFailure, setBootFailure] = useState(false),
    [bootAttempt, setBootAttempt] = useState(0);
  const playingRef = useRef(playing);
  const lastNavigation = useRef(0);
  const startupRef = useRef<HTMLDivElement>(null);
  playingRef.current = playing;
  useTvNetworkServer(settingsReady && settings.tvNetworkEnabled);
  const tmdbStatus = useTmdbSync(loaded && !catalogLoading && !busy && !playing && !detail && section === "Configurações", settings.tmdbEnabled && settings.tmdbLibrarySync, settings.tmdbToken);
  const previous = useRef<HTMLElement | null>(null),
    liveRows = useRef<Media[]>([]),
    navRef = useRef<HTMLElement | null>(null);
  // Mantém o mesmo Set enquanto o conteúdo não muda, para não invalidar as projeções a cada favorito.
  const sharedPostersRef = useRef<ReadonlySet<string>>(new Set());
  const sharedPosters = useMemo(() => {
    const next = sharedPosterUrls(items), previous = sharedPostersRef.current;
    if (next.size === previous.size && [...next].every((url) => previous.has(url))) return previous;
    return (sharedPostersRef.current = next);
  }, [items]);
  // Projeção (TMDB + capa válida) por item: só itens novos ou alterados são recalculados.
  const projections = useMemo(() => new WeakMap<Media, Media>(), [settings.tmdbEnabled, sharedPosters]);
  const parentalUnlocked = useParentalAccess((state) => state.unlocked);
  const unlockedFolders = useParentalAccess((state) => state.folders);
  const visible = useMemo(() => {
    const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id));
    return items.filter(
      (m) => enabled.has(m.sourceId) && !(m.kind === "live" && !m.url) &&
        !contentLocked(m, settings, { unlocked: parentalUnlocked, folders: unlockedFolders }),
    ).map((item) => {
      const cached = projections.get(item);
      if (cached) return cached;
      let projected = withTmdb(item, settings.tmdbEnabled);
      if (projected.kind === "movie" || projected.kind === "series") {
        const image = usablePoster(projected.image, projected.title, sharedPosters) ||
          usablePoster(item.image, item.title, sharedPosters);
        if (image !== projected.image) projected = { ...projected, image };
      }
      projections.set(item, projected);
      return projected;
    });
  }, [items, sources, projections, settings.tmdbEnabled, settings.parentalPin, settings.parentalEnabled, settings.parentalFolders, parentalUnlocked, unlockedFolders, sharedPosters]);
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
    live = useMemo(() => sortChannels(visible.filter((m) => m.kind === "live")), [visible]),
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
        await load();
        const source = await receiveProvisioning();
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
            result: state.failedImport ? "source-error" : "ok",
          });
        }
      } catch {
        setBootFailure(true);
      }
    })();
  }, [bootAttempt]);
  useEffect(() => startManagement(), []);
  useEffect(() => {
    if (!settingsReady) return;
    document.documentElement.dataset.appearanceReady = "true";
    document.documentElement.style.setProperty("--accent", settings.accent);
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.accent, settings.theme, settingsReady]);
  const opening = !loaded || firstImport || catalogUpdating;
  useEffect(() => {
    if (catalogUpdating) {
      setPlaying(null);
      setDetail(null);
      setExit(false);
    }
  }, [catalogUpdating]);
  useEffect(() => {
    if (opening) return;
    const check = () => {
      if (!document.hidden && !playingRef.current) void refreshSourceExpirations().catch(() => {});
    };
    check();
    const timer = setInterval(check, 3600000);
    return () => clearInterval(timer);
  }, [opening]);
  useEffect(() => {
    if (!opening) navRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [opening]);
  useEffect(() => {
    if (opening) startupRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [opening, busy, failedImport, bootFailure]);
  useEffect(() => {
    const onInput = () => { lastNavigation.current = Date.now(); };
    document.addEventListener("keydown", onInput, true);
    document.addEventListener("pointerdown", onInput, true);
    return () => {
      document.removeEventListener("keydown", onInput, true);
      document.removeEventListener("pointerdown", onInput, true);
    };
  }, []);
  useEffect(() => {
    const attempts = new Map<string, number>();
    const t = setInterval(() => {
      const state = useStore.getState();
      if (document.hidden || state.busy || state.catalogLoading || playingRef.current || state.firstImport ||
          Date.now() - lastNavigation.current < 3000) return;
      {
        const epgSource = state.sources.find(
          (s) =>
            s.enabled &&
            s.epg &&
            Date.now() - (s.epgUpdated || 0) > 4 * 3600000 &&
            Date.now() - (attempts.get("epg:" + s.id) || 0) > 300000,
        );
        if (epgSource) {
          attempts.set("epg:" + epgSource.id, Date.now());
          void state.updateEpg(epgSource);
        }
      }
    }, 2000);
    return () => clearInterval(t);
  }, []);
  const stop = () => setPlaying(null);
  useEffect(() => {
    const lock = () => {
      if (document.hidden) useParentalAccess.setState({ unlocked: false, folders: [] });
    };
    document.addEventListener("visibilitychange", lock);
    return () => document.removeEventListener("visibilitychange", lock);
  }, []);
  useEffect(() => {
    if (!settings.parentalPin || settings.parentalEnabled === false || parentalUnlocked) return;
    const access = { unlocked: parentalUnlocked, folders: unlockedFolders };
    if (playing && contentLocked(playing.item, settings, access)) setPlaying(null);
    if (detail && contentLocked(detail, settings, access)) setDetail(null);
  }, [settings.parentalPin, settings.parentalEnabled, settings.parentalFolders, parentalUnlocked, unlockedFolders, playing?.item.id, detail?.id]);
  const returnToLive = (id: string) => {
    setLiveReturn({ id });
    setPresentation("preview");
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".live-channel.is-playing")?.focus(),
    );
  };
  const back = () => {
    if (useStore.getState().catalogUpdating) return;
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog) {
      dialog.close();
      return;
    }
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
    useStore.getState().pauseBackgroundImport();
    // Para o "próximo episódio" funcionar mesmo vindo de "Continuar assistindo".
    if (m.kind === "series" && m.episode) void useStore.getState().ensureEpisodes(m).catch(() => {});
    previous.current = document.activeElement as HTMLElement;
    setPresentation(preview ? "preview" : "fullscreen");
    setPlaying({ item: m, startAt });
  };
  const channel = (delta: number) => {
    if (playing?.item.kind !== "live") return;
    const rows = liveRows.current.length ? liveRows.current : live;
    const idx = rows.findIndex((m) => m.id === playing?.item.id);
    if (rows.length) {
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
  if (opening) {
    return (
      <div className="startup-screen" ref={startupRef}>
        <strong>TOP PLAYER</strong>
        {catalogUpdating && <h1>Atualizando lista IPTV</h1>}
        {catalogUpdating && <span>{catalogStage}</span>}
        {!bootFailure && (!failedImport || busy) && (
          <div className="startup-progress">
            <progress aria-label="Carregamento do catálogo" max={100} value={catalogProgress} />
            {catalogProgress !== undefined && <span>{catalogProgress}%</span>}
          </div>
        )}
        <span role="status">{bootFailure ? "Não foi possível abrir a biblioteca local." :
          message || "Carregando sua biblioteca…"}</span>
        {catalogUpdating && <p>Aguarde nesta tela. A biblioteca será aberta ao concluir. A porcentagem indica o progresso da etapa atual.</p>}
        {bootFailure && <button onClick={() => {
          setBootFailure(false);
          setBootAttempt((attempt) => attempt + 1);
        }}>Tentar novamente</button>}
        {catalogUpdating && busy && !catalogStage.startsWith("4 de 4") && catalogProgress !== 100 && <button onClick={() => useStore.getState().cancelImport()}>Cancelar importação</button>}
        {failedImport && !busy && <>
          <button onClick={() => void refresh(failedImport)}>Tentar novamente</button>
          <button onClick={() => {
            useStore.setState({ firstImport: false, failedImport: undefined });
            navigate("Configurações", "Listas IPTV");
          }}>Gerenciar fontes</button>
        </>}
      </div>
    );
  }
  const compactCatalog = section === "Filmes" || section === "Séries";
  const brand = (
    <>
      <span>TOP PLAYER <b>TV</b></span>
      {settings.showClock && <HeaderClock format={settings.clockFormat} />}
    </>
  );
  return (
    <PausePosterLoading.Provider value={!!playing && presentation === "fullscreen"}>
    <div
      className={`shell ${["TV ao Vivo", "Filmes", "Séries", "Favoritos", "Pesquisar", "Configurações"].includes(section) ? "immersive-section" : ""} section-${section === "TV ao Vivo" ? "live" : "library"}`}
    >
      <Keyboard />
      <aside className="app-sidebar">
        <div className="brand">
          <span>▶</span> TOP<span>PLAYER</span>
        </div>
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
        <ParentalControl />
        <div className="sidebar-bottom">
          <i /> Biblioteca pessoal
          <small>
            {visible.length.toLocaleString("pt-BR")} registros ·{" "}
            {sources.filter((s) => s.enabled).length} fontes
          </small>
        </div>
      </aside>
      <main className={section === "Início" ? "home-main" :
        compactCatalog ? "fixed-catalog-layout" : section === "Configurações" ? "fixed-settings-layout" : undefined}>
        {!compactCatalog && <div className="topline">
          <span>
            {section === "Início"
              ? "BEM-VINDO AO SEU ESPAÇO"
              : section.toUpperCase()}
          </span>
          <div className="topline-brand">
            {brand}
          </div>
        </div>}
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
            brand={brand}
            items={movies}
            prefetch={!playing && !detail && !busy}
            onSelect={select}
          />
        )}
        {section === "Séries" && (
          <Catalog
            key="series"
            title="Séries"
            brand={brand}
            items={series}
            sharedPosters={sharedPosters}
            prefetch={!playing && !detail && !busy}
            onSelect={select}
          />
        )}
        {section === "Favoritos" && (
          <Catalog
            key="favorites"
            title="Favoritos"
            items={favorites}
            prefetch={!playing && !detail && !busy}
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
            ""}
          {failedImport && !busy && <button onClick={() => void refresh(failedImport)}>Tentar novamente</button>}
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
      {exit && (
        <div className="modal-backdrop">
          <div className="modal exit-dialog" role="dialog" aria-label="Sair">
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
    </PausePosterLoading.Provider>
  );
}
