import { epgIndex, channelProgrammes } from "../epg/association";
import { useStore } from "../app/store";
import { useMemo, useState } from "react";
import type { Media, Programme } from "../models";
const hour = 3600000;
export function Guide({
  channels,
  programmes,
  onSelect,
}: {
  channels: Media[];
  programmes: Programme[];
  onSelect: (m: Media) => void;
}) {
  const [offset, setOffset] = useState(0),
    [page, setPage] = useState(0);
  const shift = useStore((s) => s.settings.epgShift);
  const index = useMemo(() => epgIndex(programmes, shift), [programmes, shift]);
  const start = Math.floor(Date.now() / hour) * hour + offset * hour,
    end = start + 6 * hour;
  return (
    <section className="guide">
      <div className="actions">
        <h2>Guia de programação</h2>
        <button onClick={() => setOffset((o) => o - 6)}>← 6 horas</button>
        <button onClick={() => setOffset(0)}>Agora</button>
        <button onClick={() => setOffset((o) => o + 6)}>6 horas →</button>
      </div>
      <p>
        {new Date(start).toLocaleDateString("pt-BR")} · Horário local do
        dispositivo
      </p>
      <div className="guide-header">
        <span>CANAL</span>
        <div>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i}>
              {new Date(start + i * hour).toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          ))}
        </div>
      </div>
      {channels.slice(page * 20, (page + 1) * 20).map((m) => {
        const rows = channelProgrammes(index, m).filter(
          (p) => p.end > start && p.start < end,
        );
        return (
          <div className="guide-row" key={m.id}>
            <button onClick={() => onSelect(m)}>{m.title}</button>
            <div className="guide-track">
              {rows.length ? (
                rows.map((p) => (
                  <button
                    key={p.id}
                    style={{
                      left:
                        ((Math.max(start, p.start) - start) / (end - start)) *
                          100 +
                        "%",
                      width:
                        ((Math.min(end, p.end) - Math.max(start, p.start)) /
                          (end - start)) *
                          100 +
                        "%",
                    }}
                    onClick={() => onSelect(m)}
                    title={p.description}
                  >
                    <strong>{p.title}</strong>
                    <small>
                      {new Date(p.start).toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </button>
                ))
              ) : (
                <span>Programação indisponível</span>
              )}
            </div>
          </div>
        );
      })}
      <div className="actions pagination">
        <button disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          Canais anteriores
        </button>
        <button
          disabled={(page + 1) * 20 >= channels.length}
          onClick={() => setPage((p) => p + 1)}
        >
          Próximos canais
        </button>
      </div>
    </section>
  );
}
