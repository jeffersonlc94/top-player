import { useEffect, useRef, useState } from "react";
export const boundedTime = (value: number, duration: number) =>
  Math.max(
    0,
    Math.min(
      Number.isFinite(duration) ? duration : 0,
      Number.isFinite(value) ? value : 0,
    ),
  );
export const scrubStep = (heldMs: number) =>
  heldMs >= 3000 ? 120000 : heldMs >= 1500 ? 30000 : 10000;
export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
export function Timeline({
  position,
  duration,
  onCommit,
  onActivity,
  onDown,
}: {
  position: number;
  duration: number;
  onCommit: (ms: number) => Promise<void>;
  onActivity: () => void;
  onDown: () => void;
}) {
  const [draft, setDraft] = useState<number | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const draftRef = useRef<number | null>(null),
    hold = useRef<{
      direction: number;
      started: number;
      timer: ReturnType<typeof setInterval>;
    } | null>(null),
    latest = useRef({ position, duration });
  latest.current = { position, duration };
  const stop = () => {
    if (hold.current) clearInterval(hold.current.timer);
    hold.current = null;
  };
  const reset = () => {
    stop();
    draftRef.current = null;
    setDraft(null);
  };
  useEffect(() => {
    const release = (e: KeyboardEvent) => {
      if (
        ["ArrowLeft", "ArrowRight"].includes(e.key) ||
        [37, 39].includes(e.keyCode)
      )
        stop();
    };
    window.addEventListener("keyup", release);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", stop);
    };
  }, []);
  const step = (direction: number, elapsed: number) => {
    const v = boundedTime(
      (draftRef.current ?? latest.current.position) +
        direction * scrubStep(elapsed),
      latest.current.duration,
    );
    draftRef.current = v;
    setDraft(v);
    onActivity();
  };
  const value = draft ?? position;
  return (
    <div className={`timeline ${draft !== null ? "is-scrubbing" : ""}`}>
      <div
        role="slider"
        aria-label="Posição do vídeo"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration / 1000)}
        aria-valuenow={Math.round(value / 1000)}
        aria-valuetext={clock(value)}
        aria-disabled={!duration || pending}
        tabIndex={duration ? 0 : -1}
        className="timeline-focus"
        onFocus={onActivity}
        onBlur={() => {
          stop();
          if (!pending) reset();
        }}
        onKeyDown={async (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            onDown();
          } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            if (!duration || pending) return;
            const direction = e.key === "ArrowRight" ? 1 : -1;
            if (hold.current?.direction === direction) return;
            stop();
            setError("");
            step(direction, 0);
            const started = Date.now();
            const timer = setInterval(() => {
              const age = Date.now() - started;
              if (age >= 350) step(direction, age);
            }, 180);
            hold.current = { direction, started, timer };
          } else if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            stop();
            if (draftRef.current === null || pending) return;
            const target = draftRef.current;
            setPending(true);
            try {
              await onCommit(target);
              reset();
            } catch {
              setError("Não foi possível buscar este ponto neste formato.");
            } finally {
              setPending(false);
            }
          } else if (e.key === "Escape" || e.keyCode === 10009) {
            if (draftRef.current !== null || pending) {
              e.preventDefault();
              e.stopPropagation();
              if (!pending) reset();
            }
          }
        }}
      >
        <div className="timeline-rail">
          <span
            className="timeline-played"
            style={{
              width: `${duration ? Math.min(100, (position / duration) * 100) : 0}%`,
            }}
          />
          <span
            className="timeline-marker"
            style={{ left: `${duration ? (value / duration) * 100 : 0}%` }}
          />
        </div>
        <div className="timeline-times">
          <span>{clock(position)}</span>
          <strong>
            {pending
              ? "Buscando…"
              : draft !== null
                ? `Ir para ${clock(draft)} · OK confirma · Voltar cancela`
                : "← → Escolher ponto · OK confirma"}
          </strong>
          <span>{clock(duration)}</span>
        </div>
      </div>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
