import { useSupplementalTracks } from "../services/supplementalTracks";
import { Timeline } from "../components/Timeline";
import { TrackMenu } from "../components/TrackMenu";
import { LiveProgramme } from "../components/LiveProgramme";
import { recordDiagnostic } from "../performance/sessionLog";
import { refreshedEpisode, repairEpisodeUrl } from "../services/metadata";
import {
  itemPreferences,
  saveItemPreferences,
  type ItemPreferences,
} from "../player/preferences";
import { normalizeTracks, preferredTrack, type Track } from "../player/tracks";
import { useEffect, useRef, useState } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { SamsungAvPlayAdapter, avplay } from "../player/SamsungAvPlayAdapter";
import { Html5VideoAdapter } from "../player/Html5VideoAdapter";
import type { PlayerAdapter, VideoAspect } from "../player/PlayerAdapter";
import { retryDelay } from "../player/PlayerAdapter";
import { formatLabels, identifyFormat, playbackUrl } from "../player/formats";
import { Subtitle } from "../components/Subtitle";
export function Player({
  item,
  onClose,
  onChannel,
  onNext,
  upcomingEpisode,
  presentation = "fullscreen",
  onFullscreen,
  startAt,
}: {
  item: Media;
  onClose: () => void;
  onChannel: (delta: number) => void;
  onNext: () => void;
  upcomingEpisode?: Media;
  presentation?: "preview" | "fullscreen";
  onFullscreen?: () => void;
  startAt?: number;
}) {
  const video = useRef<HTMLVideoElement>(null),
    playbackButton = useRef<HTMLButtonElement>(null),
    host = useRef<HTMLDivElement>(null),
    adapter = useRef<PlayerAdapter | null>(null);
  const [status, setStatus] = useState("Conectando…"),
    [tracks, setTracks] = useState<Track[]>([]),
    [trackMenu, setTrackMenu] = useState(false),
    [subtitleDelay, setSubtitleDelay] = useState(0),
    [selectedTracks, setSelectedTracks] = useState<Record<string, number>>({}),
    [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0),
    [caption, setCaption] = useState(""),
    [rect, setRect] = useState({ left: 0, top: 0, width: 0, height: 0 }),
    [controls, setControls] = useState(true);
  const [aspect, setAspect] = useState<VideoAspect>("original");
  const [liveRestart, setLiveRestart] = useState(0);
  const aspectRef = useRef<VideoAspect>("original");
  const allowAspect = item.kind === "movie" || item.kind === "series";
  const settings = useStore((s) => s.settings),
    patch = useStore((s) => s.patch),
    statusRef = useRef(status),
    callbacks = useRef({ onClose, onChannel, onNext }),
    captionRef = useRef(settings.subtitles);
  statusRef.current = status;
  callbacks.current = { onClose, onChannel, onNext };
  captionRef.current = settings.subtitles;
  const controlsActivity = useRef<() => void>(() => {});
  const rediscover = useRef<(rows: any[]) => void>(() => {});
  const preferences = useRef<ItemPreferences>({});
  const remember = (patch: ItemPreferences) => {
    preferences.current = { ...preferences.current, ...patch };
    void saveItemPreferences(item, preferences.current).catch(() => {});
  };
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(
    settings.subtitles.enabled,
  );
  const supplemental = useSupplementalTracks(
    item,
    playbackUrl(item, settings.streamFormat) || "",
    tracks,
    duration,
    item.kind !== "live" && settings.probeLanguages && settings.player === "auto" && !!avplay(),
  );
  const supplementalApplied = useRef<Record<string, number>>({});
  useEffect(() => {
    supplementalApplied.current = {};
  }, [item.id, startAt]);
  useEffect(() => {
    if (!settings.probeLanguages) return;
    for (const type of ["AUDIO", "TEXT"] as const) {
      const wanted =
        type === "AUDIO"
          ? (preferences.current.audioLanguage ?? settings.audioLanguage)
          : (preferences.current.subtitleLanguage ?? settings.subtitleLanguage);
      const target = preferredTrack(
        supplemental.tracks,
        type,
        wanted,
        type === "AUDIO"
          ? preferences.current.audioIndex
          : preferences.current.subtitleIndex,
      );
      if (
        !target ||
        target.languageOrigin !== "file" ||
        supplementalApplied.current[type] === target.index ||
        (type === "TEXT" && !subtitlesEnabled)
      )
        continue;
      if (selectedTracks[type] !== target.index) {
        try {
          adapter.current?.selectTrack(type, target.index);
          setSelectedTracks((p) => ({ ...p, [type]: target.index }));
        } catch {
          continue;
        }
      }
      supplementalApplied.current[type] = target.index;
    }
  }, [supplemental.tracks, settings.probeLanguages]);
  const preview = presentation === "preview";
  const updateRect = () => {
    const el = preview ? document.getElementById("live-preview-slot") : host.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = Math.max(0, r.left),
      top = Math.max(0, r.top),
      right = Math.min(window.innerWidth, r.right),
      bottom = Math.min(window.innerHeight, r.bottom);
    if (right <= left || bottom <= top) return;
    adapter.current?.setRect?.({
      x: Math.round((left / window.innerWidth) * 1920),
      y: Math.round((top / window.innerHeight) * 1080),
      width: Math.round(((right - left) / window.innerWidth) * 1920),
      height: Math.round(((bottom - top) / window.innerHeight) * 1080),
    });
  };
  useEffect(() => {
    const native = !!avplay() && settings.player === "auto";
    document.documentElement.classList.toggle("native-playback", native);
    document.body.classList.toggle("native-playback", native);
    document.body.classList.toggle("native-preview", native && preview);
    document.body.classList.toggle("native-fullscreen", native && !preview);
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
      if (preview) {
        const slot = document.getElementById("live-preview-slot");
        if (slot) {
          const r = slot.getBoundingClientRect();
          const next = {
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
          };
          setRect((previous) => previous.left === next.left && previous.top === next.top &&
            previous.width === next.width && previous.height === next.height ? previous : next);
        }
      }
      updateRect();
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    const slot = document.getElementById("live-preview-slot");
    if (slot) observer.observe(slot);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [preview, settings.player, item.id, startAt]);
  useEffect(() => {
    updateRect();
  }, [rect]);
  useEffect(() => {
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>,
      cueTimer: ReturnType<typeof setTimeout>,
      attempt = 0,
      failed = false,
      attemptGeneration = 0,
      healthySince = 0,
      lastMovement = Date.now(),
      lastPosition = -1,
      lastSave = 0,
      resume = startAt ?? (item.watched ? 0 : item.position || 0);
    const native = !!avplay() && settings.player === "auto";
    let replacementUrl: string | undefined;
    const save = (publish = false) => {
      const p = adapter.current?.position() || 0,
        d = adapter.current?.duration() || 0;
      if (item.kind !== "live" && p > 0) {
        resume = p;
        void useStore
          .getState()
          .saveProgress(
            item,
            {
              position: p,
              duration: d,
              lastWatched: Date.now(),
              watched: d > 0 && p / d > 0.95,
            },
            publish,
          )
          .catch(() => {});
      }
    };
    const fail = (reason?: string) => {
      if (cancelled || failed) return;
      failed = true;
      const code = reason === "AUTH" || reason === "TIMEOUT" || reason === "GATEWAY" || reason === "LIVE_EOF"
        ? reason : /FORMAT|NOT_SUPPORTED|formato/i.test(reason || "") ? "FORMAT" : "STREAM";
      recordDiagnostic("player-error", { engine: native ? "avplay" : "html5", code });
      save();
      adapter.current?.dispose();
      clearTimeout(timer);
      if (settings.retry && attempt < 3) {
        setStatus(`Reconectando (${attempt + 1}/3)…`);
        timer = setTimeout(() => {
          attempt++;
          void start();
        }, retryDelay(attempt));
      } else
        setStatus(
          reason?.includes("FORMAT") || reason?.includes("NOT_SUPPORTED")
            ? "Formato não suportado neste dispositivo"
            : reason === "AUTH"
              ? "Problema de autorização"
              : reason === "TIMEOUT"
                ? "Tempo de conexão excedido"
                : "Stream indisponível. Verifique a conexão e a fonte.",
        );
    };
    const start = async () => {
      failed = false;
      const generation = ++attemptGeneration;
      setCaption("");
      setTracks([]);
      setSelectedTracks({});
      lastMovement = Date.now();
      lastPosition = -1;
      setStatus("Conectando…");
      try {
        let url = replacementUrl || playbackUrl(item, settings.streamFormat);
        if (!url) throw Error("STREAM");
        const source = useStore
          .getState()
          .sources.find((s) => s.id === item.sourceId);
        if (source) url = repairEpisodeUrl(source, item, url);
        if (attempt === 1 && item.episode && item.seriesId && source) {
          const parent = useStore.getState().items.find((media) =>
            media.sourceId === item.sourceId && media.kind === "series" &&
            !media.episode && (media.seriesId || media.id) === item.seriesId,
          );
          const alternative = await refreshedEpisode(source, item, parent).catch(() => undefined);
          if (cancelled || generation !== attemptGeneration) return;
          if (alternative && alternative !== url) {
            url = replacementUrl = alternative;
            recordDiagnostic("player-fallback", { engine: native ? "avplay" : "html5", format: identifyFormat(url) });
          }
        }
        if (source?.gateway) {
          if (
            !settings.gatewayEnabled ||
            new URL(settings.gatewayUrl).protocol !== "https:"
          )
            throw Error("GATEWAY");
          const r = await fetch(new URL("/session", settings.gatewayUrl), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${settings.gatewayToken}`,
            },
            body: JSON.stringify({ url }),
            signal: AbortSignal.timeout(15000),
          });
          if (!r.ok)
            throw Error(
              r.status === 401 || r.status === 403 ? "AUTH" : "GATEWAY",
            );
          url = (await r.json()).url;
        }
        if (cancelled) return;
        preferences.current = await itemPreferences(item);
        setSubtitleDelay(preferences.current.subtitleDelay || 0);
        setSubtitlesEnabled(
          preferences.current.subtitleEnabled ?? captionRef.current.enabled,
        );
        if (cancelled || generation !== attemptGeneration) return;
        const applied: Record<string, number> = {};
        const discover = (rows: any[]) => {
          if (cancelled || generation !== attemptGeneration) return;
          const available = normalizeTracks(rows);
          setTracks((previous) =>
            available.map((t) => {
              const known = previous.find(
                (p) => p.type === t.type && p.index === t.index,
              );
              return !t.language && known?.language
                ? { ...t, language: known.language, label: known.label }
                : t;
            }),
          );
          const current = Object.fromEntries(
            available.filter((t) => t.active).map((t) => [t.type, t.index]),
          );
          if (Object.keys(current).length) setSelectedTracks(current);
          for (const type of ["AUDIO", "TEXT"] as const) {
            const state = useStore.getState().settings;
            const target = preferredTrack(
              available,
              type,
              type === "AUDIO"
                ? (preferences.current.audioLanguage ?? state.audioLanguage)
                : (preferences.current.subtitleLanguage ??
                    state.subtitleLanguage),
              type === "AUDIO"
                ? preferences.current.audioIndex
                : preferences.current.subtitleIndex,
            );
            const fallback = available.find(
              (t) =>
                t.type === type &&
                t.index ===
                  (type === "AUDIO"
                    ? preferences.current.audioIndex
                    : preferences.current.subtitleIndex),
            );
            const chosen = target || fallback;
            if (
              chosen &&
              applied[type] !== chosen.index &&
              (type === "AUDIO" ||
                (preferences.current.subtitleEnabled ??
                  captionRef.current.enabled))
            )
              try {
                if (current[type] !== chosen.index)
                  adapter.current?.selectTrack(type, chosen.index);
                applied[type] = chosen.index;
                setSelectedTracks((prev) => ({
                  ...prev,
                  [type]: chosen.index,
                }));
              } catch {}
          }
        };
        rediscover.current = discover;
        const options = {
          initialBuffer: settings.initialBuffer,
          resumeBuffer: settings.resumeBuffer,
          live: item.kind === "live",
          onTracks: discover,
          onStatus: (value: string) => {
            if (cancelled || generation !== attemptGeneration) return;
            setStatus(value);
            if (value === "Reproduzindo") clearTimeout(timer);
            else if (value.startsWith("Bufferizando")) {
              clearTimeout(timer);
              timer = setTimeout(() => fail("TIMEOUT"), 30000);
            }
          },
          onError: (reason?: string) => {
            if (generation === attemptGeneration) fail(reason);
          },
          onSubtitle: (text: string, ms: number) => {
            if (
              item.kind === "live" || cancelled ||
              generation !== attemptGeneration ||
              !(
                preferences.current.subtitleEnabled ??
                captionRef.current.enabled
              )
            )
              return;
            clearTimeout(cueTimer);
            setCaption(text);
            if (text)
              cueTimer = setTimeout(
                () => setCaption(""),
                Math.max(500, Math.min(ms, 30000)),
              );
          },
          onEnd: () => {
            if (item.kind === "live") {
              fail("LIVE_EOF");
              return;
            }
            void patch(item, {
              watched: true,
              position: 0,
              lastWatched: Date.now(),
            });
            if (useStore.getState().settings.autoNext)
              callbacks.current.onNext();
            else callbacks.current.onClose();
          },
        };
        adapter.current = native
          ? new SamsungAvPlayAdapter(options)
          : new Html5VideoAdapter(video.current!, options);
        timer = setTimeout(() => fail("TIMEOUT"), 30000);
        recordDiagnostic("player-open", { engine: native ? "avplay" : "html5", format: identifyFormat(url) });
        updateRect();
        await adapter.current.open(url!, resume);
        clearTimeout(timer);
        if (cancelled) return;
        updateRect();
        if (allowAspect) {
          try {
            adapter.current.setAspect?.(aspectRef.current);
          } catch {
            aspectRef.current = "original";
            setAspect("original");
          }
        }
        adapter.current.subtitle(
          item.kind !== "live" &&
            (preferences.current.subtitleEnabled ?? captionRef.current.enabled),
        );
        if (preferences.current.subtitleDelay)
          try {
            adapter.current.subtitleDelay?.(preferences.current.subtitleDelay);
          } catch {}
        discover(adapter.current.tracks());
        setDuration(adapter.current.duration());
        setPosition(adapter.current.position());

        healthySince = Date.now();
        setStatus("Reproduzindo");
        if (item.kind === "live")
          void useStore.getState().saveProgress(item, { lastWatched: Date.now() }).catch(() => {});
      } catch (error) {
        if (generation !== attemptGeneration) return;
        fail(error instanceof Error ? error.message : "STREAM");
      }
    };
    void start();
    const interval = setInterval(() => {
      if (
        statusRef.current === "Reproduzindo" &&
        healthySince &&
        Date.now() - healthySince > 10000
      )
        attempt = 0;
      if (Date.now() - lastSave >= 5000) {
        save();
        lastSave = Date.now();
      }
      const nowPosition = adapter.current?.position() || 0;
      if (nowPosition !== lastPosition) {
        lastMovement = Date.now();
        lastPosition = nowPosition;
      } else if (
        statusRef.current === "Reproduzindo" &&
        Date.now() - lastMovement > 30000
      )
        fail("TIMEOUT");
      setPosition(adapter.current?.position() || 0);
      setDuration(adapter.current?.duration() || 0);
    }, 1000);
    const keys = (e: KeyboardEvent) => {
      try {
        if ([10252, 415, 19].includes(e.keyCode) || e.key === " ") {
          e.preventDefault();
          if (e.keyCode === 415 || statusRef.current === "Pausado") {
            adapter.current?.play();
            setStatus("Reproduzindo");
          } else {
            adapter.current?.pause();
            setStatus("Pausado");
          }
        }
        const channelUp = e.keyCode === 427 || e.key === "ChannelUp";
        const channelDown = e.keyCode === 428 || e.key === "ChannelDown";
        if (channelUp || channelDown) {
          e.preventDefault();
          if (item.kind === "live") callbacks.current.onChannel(channelUp ? 1 : -1);
          return;
        }
        if (e.keyCode === 417)
          void Promise.resolve(
            adapter.current?.seek((adapter.current?.position() || 0) + 30000),
          ).catch(() => setStatus("Busca indisponível neste formato"));
        if (e.keyCode === 412)
          void Promise.resolve(
            adapter.current?.seek((adapter.current?.position() || 0) - 10000),
          ).catch(() => setStatus("Busca indisponível neste formato"));
      } catch {
        setStatus("Operação indisponível neste formato");
      }
    };
    document.addEventListener("keydown", keys);
    const hidden = () => {
      if (document.hidden) {
        save();
        adapter.current?.pause();
        setStatus("Pausado");
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancelled = true;
      attemptGeneration++;
      clearTimeout(timer);
      clearTimeout(cueTimer);
      clearInterval(interval);
      save(true);
      adapter.current?.dispose();
      adapter.current = null;
      document.documentElement.classList.remove("native-playback");
      document.body.classList.remove(
        "native-playback",
        "native-preview",
        "native-fullscreen",
      );
      document.removeEventListener("keydown", keys);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [item.id, startAt, settings.player, liveRestart]);
  useEffect(() => {
    const enabled = item.kind !== "live" && subtitlesEnabled;
    adapter.current?.subtitle(enabled);
    if (!enabled) setCaption("");
  }, [subtitlesEnabled, item.kind]);
  useEffect(() => {
    if (preview || trackMenu) {
      setControls(true);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const show = () => {
      setControls(true);
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (["Reproduzindo", "Pausado"].includes(statusRef.current)) {
          setControls(false);
          if (host.current?.contains(document.activeElement))
            (document.activeElement as HTMLElement)?.blur();
        }
      }, 6000);
    };
    controlsActivity.current = show;
    show();
    document.addEventListener("keydown", show, true);
    document.addEventListener("mousemove", show);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", show, true);
      document.removeEventListener("mousemove", show);
    };
  }, [
    preview,
    item.id,
    trackMenu,
    status === "Reproduzindo" || status === "Pausado",
  ]);
  useEffect(() => {
    const controls =
      host.current?.querySelector<HTMLElement>(".player-controls");
    if (!controls) return;
    const update = () =>
      host.current?.style.setProperty(
        "--player-controls-height",
        controls.offsetHeight + "px",
      );
    const observer = new ResizeObserver(update);
    observer.observe(controls);
    update();
    return () => observer.disconnect();
  }, [preview]);
  const closeTracks = () => {
    setTrackMenu(false);
    requestAnimationFrame(() =>
      host.current?.querySelector<HTMLElement>(".track-trigger")?.focus(),
    );
  };
  const togglePlayback = () => {
    try {
      if (statusRef.current === "Pausado") {
        adapter.current?.play();
        setStatus("Reproduzindo");
      } else {
        adapter.current?.pause();
        setStatus("Pausado");
      }
    } catch {
      setStatus("Operação indisponível neste formato");
    }
  };
  const toggleAspect = () => {
    const next = ({ original: "fill", fill: "fourThree", fourThree: "letterbox", letterbox: "original" } as const)[aspectRef.current];
    try {
      if (!adapter.current?.setAspect) throw Error("Proporção indisponível");
      adapter.current.setAspect(next);
      aspectRef.current = next;
      setAspect(next);
    } catch {
      setStatus("Proporção indisponível neste formato");
    }
  };
  const commitSeek = async (ms: number) => {
    const player = adapter.current;
    if (!player) throw Error();
    await player.seek(ms);
    if (adapter.current !== player) throw Error();
    player.play();
    setPosition(ms);
    setStatus("Reproduzindo");
  };
  const seek = (delta: number) => {
    void commitSeek((adapter.current?.position() || 0) + delta).catch(() =>
      setStatus("Busca indisponível neste formato"),
    );
  };
  useEffect(() => {
    const show = (e: KeyboardEvent) => {
      if (preview || controls || e.key !== "Enter") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      controlsActivity.current();
      requestAnimationFrame(() =>
        host.current?.querySelector<HTMLElement>(".play-toggle")?.focus(),
      );
    };
    // Em window: roda antes do ouvinte que mostra os controles e refaz este efeito.
    window.addEventListener("keydown", show, true);
    return () => window.removeEventListener("keydown", show, true);
  }, [controls, preview]);
  useEffect(() => {
    if (!trackMenu) return;
    rediscover.current(adapter.current?.tracks() || []);
    const t = setInterval(
      () => rediscover.current(adapter.current?.tracks() || []),
      2000,
    );
    return () => clearInterval(t);
  }, [trackMenu]);
  const selectTrack = (t: Track) => {
    try {
      adapter.current?.selectTrack(t.type, t.index);
      if (t.type === "TEXT") setSubtitlesEnabled(true);
      remember(
        t.type === "AUDIO"
          ? { audioLanguage: t.language, audioIndex: t.index }
          : {
              subtitleLanguage: t.language,
              subtitleIndex: t.index,
              subtitleEnabled: true,
            },
      );
      setSelectedTracks((prev) => ({ ...prev, [t.type]: t.index }));
      const current = useStore.getState().settings;
      void useStore.getState().configure({
        ...current,
        ...(t.type === "AUDIO"
          ? { audioLanguage: t.language }
          : {
              subtitleLanguage: t.language,
              subtitles: { ...current.subtitles, enabled: true },
            }),
      });
    } catch {
      setStatus("Faixa indisponível neste formato");
    }
  };
  return (
    <div
      ref={host}
      className={`player player-${presentation} ${controls ? "show-controls" : ""}`}
      style={
        preview
          ? {
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            }
          : undefined
      }
      role={preview ? undefined : "dialog"}
      aria-label="Reprodutor"
    >
      <object type="application/avplayer" className="av-object" />
      <video ref={video} playsInline />
      {item.kind !== "live" && <Subtitle
        text={caption}
        style={{ ...settings.subtitles, enabled: subtitlesEnabled }}
        preview={preview}
      />}
      {!preview &&
        !trackMenu &&
        upcomingEpisode &&
        position > 0 &&
        duration > position &&
        duration - position <= 30000 && (
          <div className="player-next-episode surface">
            <span>{upcomingEpisode.title}</span>
            <button className="primary" onClick={onNext}>
              Próximo episódio →
            </button>
          </div>
        )}
      {trackMenu && !preview && item.kind !== "live" && (
        <TrackMenu
          tracks={supplemental.tracks}
          probeStatus={supplemental.status}
          selected={selectedTracks}
          enabled={subtitlesEnabled}
          delay={subtitleDelay}
          onSelect={selectTrack}
          onClose={closeTracks}
          onDisable={() => {
            setSubtitlesEnabled(false);
            remember({ subtitleEnabled: false });
            const current = useStore.getState().settings;
            void useStore.getState().configure({
              ...current,
              subtitles: { ...current.subtitles, enabled: false },
            });
          }}
          onDelay={(ms) => {
            try {
              if (!adapter.current?.subtitleDelay) throw Error();
              const value = Math.max(-5000, Math.min(5000, ms));
              adapter.current.subtitleDelay(value);
              setSubtitleDelay(value);
              remember({ subtitleDelay: value });
            } catch {
              setStatus("Sincronização indisponível neste formato");
            }
          }}
        />
      )}
      <div className="player-controls">
        <span className="eyebrow">
          {item.kind === "live"
            ? "AO VIVO"
            : formatLabels[
                identifyFormat(playbackUrl(item, settings.streamFormat))
              ]}
        </span>
        <h1>{item.title}</h1>
        {!preview && item.kind === "live" && <LiveProgramme key={item.id} channel={item} />}
        <p role="status">{status}</p>
        {item.kind !== "live" && (
          <Timeline
            position={position}
            duration={duration}
            onCommit={commitSeek}
            onActivity={() => controlsActivity.current()}
            onDown={() => playbackButton.current?.focus()}
          />
        )}
        <div className="actions">
          {preview ? (
            <button onClick={onClose}>■ Parar prévia</button>
          ) : (
            <button ref={playbackButton} className="play-toggle" autoFocus onClick={togglePlayback}>
              {status === "Pausado" ? "Reproduzir" : "Pausar"}
            </button>
          )}
          {item.kind === "live" && status === "Pausado" && (
            <button onClick={() => {
              setStatus("Conectando ao vivo…");
              setLiveRestart((revision) => revision + 1);
            }}>Voltar ao vivo</button>
          )}
          {preview ? (
            <button className="primary" onClick={onFullscreen}>
              ⛶ Tela cheia
            </button>
          ) : (
            <>
              {item.kind !== "live" && (
                <>
                  <button onClick={() => seek(-10000)}>−10 s</button>
                  <button onClick={() => seek(30000)}>+30 s</button>
                </>
              )}
              {item.kind !== "live" && tracks.length > 0 && (
                <button
                  className="track-trigger"
                  aria-expanded={trackMenu}
                  onClick={() => setTrackMenu((v) => !v)}
                >
                  ⚙ Áudio e legendas
                </button>
              )}
              {allowAspect && (
                <button onClick={toggleAspect}>
                  Proporção de tela · {{ original: "Original", fill: "Preencher", fourThree: "4:3", letterbox: "Letterbox" }[aspect]}
                </button>
              )}
              {upcomingEpisode && (
                <button onClick={onNext}>Próximo episódio →</button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
