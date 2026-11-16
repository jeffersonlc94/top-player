import { useEffect, useRef, useState } from "react";
import type { Track } from "../player/tracks";
export function TrackMenu({
  tracks,
  probeStatus,
  selected,
  enabled,
  delay,
  onSelect,
  onDisable,
  onDelay,
  onClose,
}: {
  tracks: Track[];
  probeStatus?: string;
  selected: Record<string, number>;
  enabled: boolean;
  delay: number;
  onSelect: (t: Track) => void;
  onDisable: () => void;
  onDelay: (ms: number) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"AUDIO" | "TEXT" | "SYNC" | null>("AUDIO");
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(".track-tabs button")?.focus(),
    );
  }, []);
  const rows = tracks.filter((t) => t.type === tab),
    unknown = rows.filter((t) => !t.language).length;
  const choose = (next: typeof tab) => {
    setTab(tab === next ? null : next);
  };
  return (
    <section
      ref={root}
      className="track-panel surface"
      aria-label="Opções de reprodução"
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.keyCode === 10009) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        } else if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          e.stopPropagation();
          const active = document.activeElement as HTMLButtonElement;
          const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".track-tabs button")];
          const tabIndex = tabs.indexOf(active);
          const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
          const buttons = horizontal ? tabs : [
            ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
              "header button, .track-options button:not(:disabled), .track-sync-toggle:not(:disabled)",
            ),
          ].filter((button) => button.getClientRects().length);
          if (horizontal && tabIndex < 0) return;
          if (!horizontal) {
            const activeTab = tabs.find((button) => button.getAttribute("aria-pressed") === "true");
            const tabStop = tabs[tabIndex] || activeTab || tabs[0];
            if (tabStop) buttons.splice(1, 0, tabStop);
          }
          const index = buttons.indexOf(active);
          const offset = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
          const next = buttons[Math.max(0, Math.min(buttons.length - 1, index + offset))];
          next?.focus();
          next?.scrollIntoView({ block: "nearest" });
        }
      }}
    >
      <header>
        <h2>Áudio e legendas</h2>
        <button onClick={onClose}>Concluir</button>
      </header>
      <div className="track-tabs">
        <button
          aria-expanded={tab === "AUDIO"}
          aria-pressed={tab === "AUDIO"}
          onClick={() => choose("AUDIO")}
        >
          Áudio
        </button>
        <button
          aria-expanded={tab === "TEXT"}
          aria-pressed={tab === "TEXT"}
          onClick={() => choose("TEXT")}
        >
          Legendas
        </button>
      </div>
      <div className="track-options">
        {tab !== "SYNC" && tab !== null && (
          <>
            <h3>{tab === "AUDIO" ? "Faixas de áudio" : "Faixas de legenda"}</h3>
            {tab === "TEXT" && (
              <button aria-pressed={!enabled} onClick={onDisable}>
                Desativadas
              </button>
            )}
            {rows.map((t) => (
              <button
                key={t.index}
                aria-pressed={
                  selected[t.type] === t.index &&
                  (t.type === "AUDIO" || enabled)
                }
                onClick={() => onSelect(t)}
              >
                {t.label}
                {t.language &&
                rows.filter((r) => r.language === t.language).length > 1
                  ? ` · faixa ${rows.findIndex((r) => r.index === t.index) + 1}`
                  : ""}
                {selected[t.type] === t.index && (t.type === "AUDIO" || enabled)
                  ? " ✓"
                  : ""}
              </button>
            ))}
            {!rows.length && <p>Nenhuma faixa disponível neste conteúdo.</p>}
            {probeStatus && <p className="track-limitation">{probeStatus}</p>}
            {unknown > 0 && (
              <p className="track-limitation">
                A fonte ou o AVPlay não informou o idioma de {unknown}{" "}
                {unknown === 1 ? "faixa" : "faixas"}. A seleção usa as faixas
                reais do vídeo.
              </p>
            )}
          </>
        )}
        {tab === "SYNC" && (
          <>
            <h3>Tempo da legenda</h3>
            <p>Adiante ou atrase a legenda em relação à fala.</p>
            <p>Deslocamento: {(delay / 1000).toLocaleString("pt-BR")} s</p>
            <button onClick={() => onDelay(delay - 250)}>
              Adiantar legenda · 0,25 s
            </button>
            <button onClick={() => onDelay(delay + 250)}>
              Atrasar legenda · 0,25 s
            </button>
            <button onClick={() => onDelay(0)}>Restaurar sincronização</button>
          </>
        )}
      </div>
      <button
        className="track-sync-toggle"
        aria-expanded={tab === "SYNC"}
        disabled={!enabled || !tracks.some((t) => t.type === "TEXT")}
        onClick={() => choose("SYNC")}
      >
        Ajustar tempo da legenda
      </button>
    </section>
  );
}
