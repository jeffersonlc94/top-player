import {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { TVSelect } from "./TVSelect";
import { PosterImage } from "./PosterImage";
import { useStore } from "../app/store";
import { useVisibleEpg } from "../epg/repository";
import { shortEpg } from "../epg/short";
import type { Media, Programme } from "../models";
const half = 1800000,
  span = 4 * half;
export const guideClock = (time: number) =>
  Number.isFinite(time)
    ? new Date(time).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "--:--";
export class GuideBoundary extends Component<
  { children: ReactNode; onBack: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <section className="guide-fallback" role="alert">
        <h2>Guia de Programação indisponível</h2>
        <p>A lista de canais e a reprodução continuam disponíveis.</p>
        <button onClick={this.props.onBack}>Lista de Canais</button>
      </section>
    ) : (
      this.props.children
    );
  }
}
export function Guide({
  channels,
  restoreChannel,
  categories,
  category,
  onCategory,
  onSelect,
  onBack,
  onHighlight,
}: {
  channels: Media[];
  restoreChannel?: { id: string };
  categories: [string, number][];
  category: string;
  onCategory: (value: string) => void;
  onSelect: (media: Media) => void;
  onBack: () => void;
  onHighlight: (
    media: Media | undefined,
    programme: Programme | undefined,
  ) => void;
}) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("epg-guide") || "{}");
    } catch {
      return {};
    }
  }, []);
  const safe = (value: unknown, fallback: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value - Date.now()) < 366 * 86400000
      ? value
      : fallback;
  const [time, setTime] = useState(safe(saved.time, Date.now())),
    [start, setStart] = useState(
      safe(saved.start, Math.floor(Date.now() / half) * half - half),
    ),
    [selectedId, setSelectedId] = useState(String(saved.selectedId || "")),
    [programmeFocus, setProgrammeFocus] = useState(false),
    [count, setCount] = useState(5),
    [now, setNow] = useState(Date.now()),
    [detail, setDetail] = useState<{
      media: Media;
      programme: Programme;
    } | null>(null);
  const grid = useRef<HTMLDivElement>(null),
    root = useRef<HTMLElement>(null),
    restored = useRef(restoreChannel);
  const restorable = !!restoreChannel && restored.current !== restoreChannel &&
    channels.some((m) => m.id === restoreChannel.id);
  const shift = useStore((s) => s.settings.epgShift),
    sources = useStore((s) => s.sources);
  const selectedIndex = Math.max(
      0,
      channels.findIndex((m) => m.id === selectedId),
    ),
    first = Math.floor(selectedIndex / count) * count;
  const visible = useMemo(
    () => channels.slice(first, first + count),
    [channels, first, count],
  );
  const data = useVisibleEpg(visible, start - half, start + span + half, shift);
  const selected = channels[selectedIndex],
    selectedRows = selected ? data.rows.get(selected.id) || [] : [],
    highlightTime = programmeFocus ? time : now,
    programme = selectedRows.find((p) => p.start <= highlightTime && p.end > highlightTime);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () =>
      setCount(Math.max(3, Math.min(8, Math.floor(el.clientHeight / 76))));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    sessionStorage.setItem(
      "epg-guide",
      JSON.stringify({ time, start, selectedId: selected?.id || "" }),
    );
  }, [time, start, selected?.id]);
  useEffect(() => {
    onHighlight(selected, programme);
  }, [selected?.id, programme?.id, data.loading]);
  useLayoutEffect(() => {
    if (document.querySelector(".tv-select-backdrop .tv-options")) return;
    if (detail) {
      root.current
        ?.querySelector<HTMLElement>('[role="dialog"] button')
        ?.focus();
      return;
    }
    if (restoreChannel && restorable) {
      if (programmeFocus) {
        setProgrammeFocus(false);
        return;
      }
      if (selected?.id !== restoreChannel.id) {
        setSelectedId(restoreChannel.id);
        return;
      }
      if (selected?.id === restoreChannel.id) restored.current = restoreChannel;
    }
    root.current
      ?.querySelector<HTMLElement>('[data-guide-selected="true"]')
      ?.focus();
  }, [selected?.id, time, programmeFocus, data.loading, detail, restoreChannel, restorable]);
  useEffect(() => {
    let stopped = false;
    const timer = setTimeout(() => {
      void (async () => {
        for (let i = 0; i < visible.length && !stopped; i += 2) {
          await Promise.all(
            visible.slice(i, i + 2).map(async (media) => {
              if (
                (data.rows.get(media.id) || []).length ||
                start > Date.now() + 86400000
              )
                return;
              const source = sources.find((s) => s.id === media.sourceId);
              if (source) await shortEpg(source, media);
            }),
          );
        }
      })();
    }, 600);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [first, visible.map((m) => m.id).join("|"), start, data.loading]);
  const moveTime = (target: number) => {
    setTime(target);
    if (target < start || target >= start + span)
      setStart(Math.floor(target / half) * half - half);
  };
  const choose = (media: Media, p?: Programme) => {
    setSelectedId(media.id);
    if (p && !(p.start <= Date.now() && p.end > Date.now()))
      setDetail({ media, programme: p });
    else onSelect(media);
  };
  const navigate = (e: React.KeyboardEvent) => {
    if (
      !e.key.startsWith("Arrow") ||
      !(e.target as HTMLElement).closest("[data-guide-cell]")
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      setProgrammeFocus(false);
      const index = Math.max(
        0,
        Math.min(
          channels.length - 1,
          selectedIndex + (e.key === "ArrowDown" ? 1 : -1),
        ),
      );
      if (index === selectedIndex && e.key === "ArrowUp")
        root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
      else if (channels[index]) setSelectedId(channels[index].id);
    } else if ((e.target as HTMLElement).closest(".guide-channel")) {
      if (e.key !== "ArrowRight") return;
      const visibleProgrammes = selectedRows.filter((p) => p.end > start && p.start < start + span);
      const target = visibleProgrammes.find((p) => p.start <= now && p.end > now) ||
        visibleProgrammes.find((p) => p.start > now) || visibleProgrammes[0];
      if (target) {
        setProgrammeFocus(true);
        setTime(Math.max(target.start, start));
      }
    } else {
      const position = selectedRows.findIndex(
        (p) => p.start <= time && p.end > time,
      );
      const next =
        e.key === "ArrowRight"
          ? position >= 0
            ? selectedRows[position + 1]
            : selectedRows.find((p) => p.start > time)
          : position > 0
            ? selectedRows[position - 1]
            : [...selectedRows].reverse().find((p) => p.end <= time);
      if (e.key === "ArrowLeft" && (!next || next.end <= start)) {
        setProgrammeFocus(false);
        return;
      }
      moveTime(
        next ? next.start + 1 : time + (e.key === "ArrowRight" ? half : -half),
      );
    }
  };
  return (
    <section
      ref={root}
      className="interactive-guide"
      aria-label="Guia de Programação"
    >
      <div className="guide-controls">
        <label>
          Categorias
          <TVSelect
            aria-label="Categoria do guia"
            value={category}
            onChange={(e) => onCategory(e.target.value)}
          >
            <option value="Todas">Todos os canais</option>
            <option value="★ Favoritos">★ Favoritos</option>
            {categories.map(([name, n]) => (
              <option key={name} value={name}>
                {name} ({n})
              </option>
            ))}
          </TVSelect>
        </label>
        <button
          onClick={() => {
            const value = Date.now();
            setTime(value);
            setStart(Math.floor(value / half) * half - half);
          }}
        >
          Agora
        </button>
        <button
          aria-label="Horários anteriores"
          onClick={() => {
            setStart((s) => s - span);
            setTime((t) => t - span);
          }}
        >
          ← 2 horas
        </button>
        <button
          aria-label="Próximos horários"
          onClick={() => {
            setStart((s) => s + span);
            setTime((t) => t + span);
          }}
        >
          2 horas →
        </button>
        <small>{new Date(start).toLocaleDateString("pt-BR")}</small>
      </div>
      <div className="guide-time-header">
        <span>CANAL</span>
        <div>
          {Array.from({ length: 4 }, (_, i) => (
            <time key={i}>{guideClock(start + i * half)}</time>
          ))}
        </div>
      </div>
      <div
        ref={grid}
        className="guide-viewport"
        role="grid"
        aria-label="Canais e programas"
        aria-rowcount={channels.length}
        style={{ gridTemplateRows: `repeat(${count},minmax(0,1fr))` }}
        onKeyDown={navigate}
      >
        {visible.map((media) => {
          const rows = (data.rows.get(media.id) || [])
              .filter((p) => p.end > start && p.start < start + span)
              .slice(0, 48),
            active = media.id === selected?.id;
          const focused = programmeFocus ? rows.find((p) => p.start <= time && p.end > time) : undefined;
          return (
            <div className="guide-row" role="row" key={media.id}>
              <button
                className="guide-channel"
                data-guide-cell
                data-guide-selected={active && !focused}
                tabIndex={active && !focused ? 0 : -1}
                onFocus={() => {
                  setSelectedId(media.id);
                  setProgrammeFocus(false);
                }}
                onClick={() => onSelect(media)}
              >
                <span className="guide-logo">
                  {media.image ? <PosterImage url={media.image} /> : "◉"}
                </span>
                <strong>{media.title}</strong>
                {media.favorite && <span>★</span>}
              </button>
              <div className="guide-track">
                {now >= start && now < start + span && (
                  <i
                    className="guide-now-line"
                    style={{ left: ((now - start) / span) * 100 + "%" }}
                    aria-hidden="true"
                  />
                )}
                {rows.length ? (
                  rows.map((p) => (
                    <button
                      key={p.id}
                      data-guide-cell
                      data-guide-selected={active && p.id === focused?.id}
                      tabIndex={active && p.id === focused?.id ? 0 : -1}
                      className={
                        p.start <= now && p.end > now ? "programme-now" : ""
                      }
                      style={{
                        left:
                          ((Math.max(start, p.start) - start) / span) * 100 +
                          "%",
                        width:
                          ((Math.min(start + span, p.end) -
                            Math.max(start, p.start)) /
                            span) *
                            100 +
                          "%",
                      }}
                      onFocus={() => {
                        setSelectedId(media.id);
                        setProgrammeFocus(true);
                        if (!(p.start <= time && p.end > time))
                          setTime(p.start + 1);
                      }}
                      onClick={() => choose(media, p)}
                    >
                      <strong>{p.title}</strong>
                      <small>
                        {guideClock(p.start)} — {guideClock(p.end)}
                      </small>
                      {p.start <= now && p.end > now && (
                        <progress max={p.end - p.start} value={now - p.start} />
                      )}
                    </button>
                  ))
                ) : (
                  <span>
                    {data.loading
                      ? "Carregando programação…"
                      : "Sem informações de programação"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {!channels.length && (
          <p className="guide-empty">
            Nenhum canal nesta categoria. Escolha outra categoria ou Todos os
            canais.
          </p>
        )}
      </div>
      <footer className="guide-footer">
        <span role="status">
          {data.loading
            ? "Carregando canais visíveis…"
            : !visible.some((m) => (data.rows.get(m.id) || []).length)
              ? "EPG indisponível neste horário. Configure ou atualize a fonte em Configurações → EPG."
              : "↑ ↓ Canais · ← → Programas · OK Assistir / detalhes · Voltar Lista"}
        </span>
        <span>
          {channels.length ? first + 1 : 0}–
          {Math.min(first + count, channels.length)} / {channels.length}
        </span>
      </footer>
      {detail && (
        <div
          className="modal-backdrop"
          onKeyDown={(e) => {
            if (e.key === "Escape" || e.keyCode === 10009) {
              e.preventDefault();
              e.stopPropagation();
              setDetail(null);
            }
          }}
        >
          <article
            className="modal"
            role="dialog"
            aria-label={detail.programme.title}
          >
            <h2>{detail.programme.title}</h2>
            <p>
              {detail.media.title} · {guideClock(detail.programme.start)} —{" "}
              {guideClock(detail.programme.end)}
            </p>
            <p>
              {detail.programme.start > Date.now()
                ? "Programa futuro"
                : "Programa anterior"}
            </p>
            {detail.programme.genre && <p>{detail.programme.genre}</p>}
            <p>
              {detail.programme.description ||
                "Sinopse não fornecida pela fonte."}
            </p>
            <button autoFocus onClick={() => setDetail(null)}>
              Voltar ao guia
            </button>
          </article>
        </div>
      )}
    </section>
  );
}
