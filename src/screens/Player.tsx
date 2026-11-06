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
import type { PlayerAdapter } from "../player/PlayerAdapter";
import { retryDelay } from "../player/PlayerAdapter";
import { formatLabels, identifyFormat, playbackUrl } from "../player/formats";
import { Subtitle } from "../components/Subtitle";
export function Player({
  item,
  onClose,
  onChannel,
  onNext,
  presentation = "fullscreen",
  onFullscreen,
  startAt,
}: {
  item: Media;
  onClose: () => void;
  onChannel: (delta: number) => void;
  onNext: () => void;
  presentation?: "preview" | "fullscreen";
  onFullscreen?: () => void;
  startAt?: number;
}) {
  const video = useRef<HTMLVideoElement>(null),
    host = useRef<HTMLDivElement>(null),
    adapter = useRef<PlayerAdapter | null>(null);
  const [status, setStatus] = useState("Conectando…"),
    [tracks, setTracks] = useState<Track[]>([]),
    [trackMenu, setTrackMenu] = useState(false),
    [syncOpen, setSyncOpen] = useState(false),
    [subtitleDelay, setSubtitleDelay] = useState(0),
    [selectedTracks, setSelectedTracks] = useState<Record<string, number>>({}),
    [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0),
    [caption, setCaption] = useState(""),
    [rect, setRect] = useState({ left: 0, top: 0, width: 0, height: 0 }),
    [controls, setControls] = useState(true);
  const settings = useStore((s) => s.settings),
    patch = useStore((s) => s.patch),
    statusRef = useRef(status),
    callbacks = useRef({ onClose, onChannel, onNext }),
    captionRef = useRef(settings.subtitles);
  statusRef.current = status;
  callbacks.current = { onClose, onChannel, onNext };
  captionRef.current = settings.subtitles;
  const preferences = useRef<ItemPreferences>({});
  const remember = (patch: ItemPreferences) => {
    preferences.current = { ...preferences.current, ...patch };
    void saveItemPreferences(item, preferences.current).catch(() => {});
  };
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(
    settings.subtitles.enabled,
  );
  const preview = presentation === "preview";
  const updateRect = () => {
    const el = host.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    adapter.current?.setRect?.({
      x: Math.round((r.left / window.innerWidth) * 1920),
      y: Math.round((r.top / window.innerHeight) * 1080),
      width: Math.round((r.width / window.innerWidth) * 1920),
      height: Math.round((r.height / window.innerHeight) * 1080),
    });
  };
  useEffect(() => {
    const native = !!avplay() && settings.player === "auto";
    document.documentElement.classList.toggle("native-playback", native);
    document.body.classList.toggle("native-playback", native);
    document.body.classList.toggle("native-preview", native && preview);
    document.body.classList.toggle("native-fullscreen", native && !preview);
    const measure = () => {
      if (preview) {
        const slot = document.getElementById("live-preview-slot");
        if (slot) {
          const r = slot.getBoundingClientRect();
          setRect({
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
          });
        }
      }
      requestAnimationFrame(updateRect);
    };
    measure();
    const observer = new ResizeObserver(measure);
    const slot = document.getElementById("live-preview-slot");
    if (slot) observer.observe(slot);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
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
      resume = startAt ?? (item.watched ? 0 : item.position || 0);
    const native = !!avplay() && settings.player === "auto";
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
      lastMovement = Date.now();
      lastPosition = -1;
      setStatus("Conectando…");
      try {
        let url = playbackUrl(item, settings.streamFormat);
        if (!url) throw Error("STREAM");
        const source = useStore
          .getState()
          .sources.find((s) => s.id === item.sourceId);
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
        const discover = (rows: any[]) => {
          if (cancelled || generation !== attemptGeneration) return;
          const available = normalizeTracks(rows);
          setTracks(available);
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
              (type === "AUDIO" ||
                (preferences.current.subtitleEnabled ??
                  captionRef.current.enabled))
            )
              try {
                adapter.current?.selectTrack(type, chosen.index);
                setSelectedTracks((prev) => ({
                  ...prev,
                  [type]: chosen.index,
                }));
              } catch {}
          }
        };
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
              cancelled ||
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
        await adapter.current.open(url!, resume);
        clearTimeout(timer);
        if (cancelled) return;
        updateRect();
        adapter.current.subtitle(
          preferences.current.subtitleEnabled ?? captionRef.current.enabled,
        );
        if (preferences.current.subtitleDelay)
          try {
            adapter.current.subtitleDelay?.(preferences.current.subtitleDelay);
          } catch {}
        discover(adapter.current.tracks());

        healthySince = Date.now();
        setStatus("Reproduzindo");
        if (item.kind === "live") void patch(item, { lastWatched: Date.now() });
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
      save();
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
    }, 5000);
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
        if (e.keyCode === 427) callbacks.current.onChannel(1);
        if (e.keyCode === 428) callbacks.current.onChannel(-1);
        if (e.keyCode === 417)
          adapter.current?.seek((adapter.current?.position() || 0) + 30000);
        if (e.keyCode === 412)
          adapter.current?.seek((adapter.current?.position() || 0) - 10000);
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
      document.documentElement.classList.remove("native-playback");
      document.body.classList.remove(
        "native-playback",
        "native-preview",
        "native-fullscreen",
      );
      document.removeEventListener("keydown", keys);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [item.id, startAt, settings.player]);
  useEffect(() => {
    adapter.current?.subtitle(subtitlesEnabled);
    if (!subtitlesEnabled) setCaption("");
  }, [subtitlesEnabled]);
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
        if (statusRef.current === "Reproduzindo") {
          setControls(false);
          if (host.current?.contains(document.activeElement))
            (document.activeElement as HTMLElement)?.blur();
        }
      }, 6000);
    };
    show();
    document.addEventListener("keydown", show);
    document.addEventListener("mousemove", show);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", show);
      document.removeEventListener("mousemove", show);
    };
  }, [preview, item.id, trackMenu]);
  const seek = (delta: number) =>
    adapter.current?.seek((adapter.current?.position() || 0) + delta);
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
      <Subtitle
        text={caption}
        style={{ ...settings.subtitles, enabled: subtitlesEnabled }}
        preview={preview}
      />
      {trackMenu && !preview && (
        <section
          className="track-panel surface"
          aria-label="Opções de reprodução"
          onKeyDown={(e) => {
            if (e.key === "Escape" || e.keyCode === 10009) {
              e.preventDefault();
              e.stopPropagation();
              setTrackMenu(false);
              host.current
                ?.querySelector<HTMLElement>("[aria-expanded]")
                ?.focus();
            } else if (e.key.startsWith("Arrow")) {
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                const buttons = [
                  ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    "button:not(:disabled)",
                  ),
                ];
                const index = buttons.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                const next =
                  buttons[
                    Math.max(
                      0,
                      Math.min(
                        buttons.length - 1,
                        index + (e.key === "ArrowDown" ? 1 : -1),
                      ),
                    )
                  ];
                next?.focus();
                next?.scrollIntoView({ block: "nearest" });
              }
            }
          }}
        >
          <h2>Áudio e legendas</h2>
          <button
            className="track-done"
            onClick={() => {
              setTrackMenu(false);
              host.current
                ?.querySelector<HTMLElement>("[aria-expanded]")
                ?.focus();
            }}
          >
            Concluir
          </button>
          {(["AUDIO", "TEXT"] as const).map((type) => {
            const rows = tracks.filter((t) => t.type === type);
            return (
              rows.length > 0 && (
                <div key={type}>
                  <h3>{type === "AUDIO" ? "Áudio" : "Legendas"}</h3>
                  {type === "TEXT" && (
                    <button
                      aria-pressed={!subtitlesEnabled}
                      onClick={() => {
                        setSubtitlesEnabled(false);
                        remember({ subtitleEnabled: false });
                        void useStore.getState().configure({
                          ...useStore.getState().settings,
                          subtitles: {
                            ...settings.subtitles,
                            enabled: false,
                          },
                        });
                      }}
                    >
                      Desativadas
                    </button>
                  )}
                  {rows.map((t) => (
                    <button
                      key={t.index}
                      aria-pressed={
                        selectedTracks[type] === t.index &&
                        (type === "AUDIO" || subtitlesEnabled)
                      }
                      onClick={() => {
                        try {
                          adapter.current?.selectTrack(type, t.index);
                          if (type === "TEXT") setSubtitlesEnabled(true);
                          remember(
                            type === "AUDIO"
                              ? {
                                  audioLanguage: t.language,
                                  audioIndex: t.index,
                                }
                              : {
                                  subtitleLanguage: t.language,
                                  subtitleIndex: t.index,
                                  subtitleEnabled: true,
                                },
                          );
                          setSelectedTracks((prev) => ({
                            ...prev,
                            [type]: t.index,
                          }));
                          const current = useStore.getState().settings;
                          void useStore.getState().configure({
                            ...current,
                            ...(type === "AUDIO"
                              ? { audioLanguage: t.language }
                              : {
                                  subtitleLanguage: t.language,
                                  subtitles: {
                                    ...current.subtitles,
                                    enabled: true,
                                  },
                                }),
                          });
                        } catch {
                          setStatus("Faixa indisponível neste formato");
                        }
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )
            );
          })}
          {!!tracks.some((t) => t.type === "TEXT") && subtitlesEnabled && (
            <div className="subtitle-sync">
              <button
                aria-expanded={syncOpen}
                onClick={() => setSyncOpen((v) => !v)}
              >
                Ajustar tempo da legenda
              </button>
              {syncOpen && (
                <div>
                  {" "}
                  <div className="actions">
                    <p>
                      Ajuste apenas se a legenda aparecer antes ou depois da
                      fala. Cada passo equivale a um quarto de segundo.
                    </p>
                    <span>
                      Deslocamento:{" "}
                      {(subtitleDelay / 1000).toLocaleString("pt-BR")} s
                    </span>
                    {[-250, 250].map((delta) => (
                      <button
                        key={delta}
                        onClick={() => {
                          const value = Math.max(
                            -5000,
                            Math.min(5000, subtitleDelay + delta),
                          );
                          try {
                            if (!adapter.current?.subtitleDelay) throw Error();
                            adapter.current.subtitleDelay(value);
                            setSubtitleDelay(value);
                            remember({ subtitleDelay: value });
                          } catch {
                            setStatus("Sincronia indisponível neste formato");
                          }
                        }}
                      >
                        {delta > 0
                          ? "Atrasar legenda · 0,25 s"
                          : "Adiantar legenda · 0,25 s"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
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
        <p role="status">{status}</p>
        {item.kind !== "live" && (
          <>
            <progress max={duration || 1} value={position} />
            <p>
              {new Date(position).toISOString().slice(11, 19)} /{" "}
              {new Date(duration).toISOString().slice(11, 19)}
            </p>
          </>
        )}
        <div className="actions">
          <button autoFocus={!preview} onClick={onClose}>
            {preview
              ? "■ Parar prévia"
              : item.kind === "live"
                ? "← Voltar aos canais"
                : "← Fechar"}
          </button>
          {preview ? (
            <button className="primary" onClick={onFullscreen}>
              ⛶ Tela cheia
            </button>
          ) : (
            <>
              <button
                onClick={() => {
                  adapter.current?.play();
                  setStatus("Reproduzindo");
                }}
              >
                Reproduzir
              </button>
              <button
                onClick={() => {
                  adapter.current?.pause();
                  setStatus("Pausado");
                }}
              >
                Pausar
              </button>
              {item.kind !== "live" && (
                <>
                  <button onClick={() => seek(-10000)}>−10 s</button>
                  <button onClick={() => seek(30000)}>+30 s</button>
                </>
              )}
              {tracks.length > 0 && (
                <button
                  aria-expanded={trackMenu}
                  onClick={() => {
                    setTrackMenu((v) => !v);
                    setSyncOpen(false);
                    requestAnimationFrame(() =>
                      (
                        host.current?.querySelector<HTMLElement>(
                          '.track-panel [aria-pressed="true"]',
                        ) ||
                        host.current?.querySelector<HTMLElement>(
                          ".track-panel button",
                        )
                      )?.focus(),
                    );
                  }}
                >
                  ⚙ Áudio e legendas
                </button>
              )}
              {item.kind === "series" && item.episode && (
                <button onClick={onNext}>Próximo episódio →</button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
