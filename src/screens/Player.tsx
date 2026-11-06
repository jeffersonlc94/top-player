import { useEffect, useRef, useState } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { SamsungAvPlayAdapter, avplay } from "../player/SamsungAvPlayAdapter";
import { Html5VideoAdapter } from "../player/Html5VideoAdapter";
import type { PlayerAdapter } from "../player/PlayerAdapter";
import { retryDelay } from "../player/PlayerAdapter";
export function Player({
  item,
  onClose,
  onChannel,
  onNext,
}: {
  item: Media;
  onClose: () => void;
  onChannel: (delta: number) => void;
  onNext: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    adapter = useRef<PlayerAdapter | null>(null);
  const [status, setStatus] = useState("Conectando…"),
    [tracks, setTracks] = useState<any[]>([]),
    [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0);
  const statusRef = useRef(status);
  statusRef.current = status;
  const settings = useStore((s) => s.settings),
    patch = useStore((s) => s.patch);
  useEffect(() => {
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>,
      attempt = 0,
      failed = false,
      resume = item.watched ? 0 : item.position || 0;
    const native = avplay() && settings.player === "auto";
    document.body.classList.toggle("native-player", !!native);
    const save = () => {
      const p = adapter.current?.position() || 0,
        d = adapter.current?.duration() || 0;
      if (item.kind !== "live" && p > 0) {
        resume = p;
        void patch(item, {
          position: p,
          duration: d,
          lastWatched: Date.now(),
          watched: d > 0 && p / d > 0.95,
        });
      }
    };
    const fail = () => {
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
          "Stream indisponível. Verifique conexão, autorização e formato.",
        );
    };
    const start = async () => {
      failed = false;
      try {
        let url = item.url;
        if (!url) throw Error("Sem URL");
        const source = useStore
          .getState()
          .sources.find((s) => s.id === item.sourceId);
        if (source?.gateway) {
          if (new URL(settings.gatewayUrl).protocol !== "https:")
            throw Error("Gateway exige HTTPS");
          if (!settings.gatewayEnabled)
            throw Error("Gateway obrigatório desativado");
          const r = await fetch(new URL("/session", settings.gatewayUrl), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${settings.gatewayToken}`,
            },
            body: JSON.stringify({ url }),
            signal: AbortSignal.timeout(15000),
          });
          if (!r.ok) throw Error("Gateway indisponível");
          url = (await r.json()).url;
        }
        if (cancelled) return;
        const opts = {
          initialBuffer: settings.initialBuffer,
          resumeBuffer: settings.resumeBuffer,
          live: item.kind === "live",
          onStatus: (v: string) => {
            if (!cancelled) {
              setStatus(v);
              if (v === "Reproduzindo") clearTimeout(timer);
              else if (v.startsWith("Bufferizando")) {
                clearTimeout(timer);
                timer = setTimeout(fail, 30000);
              }
            }
          },
          onError: fail,
          onEnd: () => {
            void patch(item, {
              watched: true,
              position: 0,
              lastWatched: Date.now(),
            });
            onNext();
          },
        };
        adapter.current = native
          ? new SamsungAvPlayAdapter(opts)
          : new Html5VideoAdapter(video.current!, opts);
        timer = setTimeout(fail, 30000);
        await adapter.current.open(url!, resume);
        clearTimeout(timer);
        if (cancelled) return;
        setStatus("Reproduzindo");
        setTracks(adapter.current.tracks());
      } catch {
        fail();
      }
    };
    void start();
    const interval = setInterval(() => {
      save();
      setPosition(adapter.current?.position() || 0);
      setDuration(adapter.current?.duration() || 0);
    }, 5000);
    const keys = (e: KeyboardEvent) => {
      try {
        if ([10252, 415, 19].includes(e.keyCode) || e.key === " ") {
          e.preventDefault();
          e.keyCode === 415
            ? adapter.current?.play()
            : e.keyCode === 19
              ? adapter.current?.pause()
              : statusRef.current === "Pausado"
                ? (adapter.current?.play(), setStatus("Reproduzindo"))
                : (adapter.current?.pause(), setStatus("Pausado"));
        }
        if (e.keyCode === 427) onChannel(1);
        if (e.keyCode === 428) onChannel(-1);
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
      clearTimeout(timer);
      clearInterval(interval);
      save();
      adapter.current?.dispose();
      document.body.classList.remove("native-player");
      document.removeEventListener("keydown", keys);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [item.id]);
  return (
    <div className="player" role="dialog" aria-label="Reprodutor">
      <object type="application/avplayer" className="av-object" />
      <video ref={video} playsInline />
      <div className="player-controls">
        <span className="eyebrow">AGORA REPRODUZINDO</span>
        <h1>{item.title}</h1>
        <p role="status">{status}</p>
        {item.kind !== "live" && (
          <progress max={duration || 1} value={position} />
        )}
        <div className="actions">
          <button autoFocus onClick={onClose}>
            ← Fechar
          </button>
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
              <button onClick={() => adapter.current?.seek(position - 10000)}>
                −10 s
              </button>
              <button onClick={() => adapter.current?.seek(position + 30000)}>
                +30 s
              </button>
            </>
          )}
          <button onClick={() => adapter.current?.subtitle(false)}>
            Ocultar legendas
          </button>
          {tracks.map((t, i) => (
            <button
              key={i}
              onClick={() => {
                try {
                  adapter.current?.selectTrack(t.type, t.index);
                } catch {
                  setStatus("Faixa indisponível");
                }
              }}
            >
              {t.type} {t.index + 1}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
