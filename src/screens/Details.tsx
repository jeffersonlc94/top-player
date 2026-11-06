import { epgIndex, channelProgrammes, currentNext } from "../epg/association";
import { useEffect, useMemo, useState } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { PosterImage } from "../components/PosterImage";
import { episodes } from "../providers/XtreamProvider";
import {
  supportsMetadata,
  sourceMetadata,
  searchMetadata,
  tmdbDetails,
} from "../services/metadata";
import { nowNext } from "../epg/xmltv";
import { formatsFor, formatLabels } from "../player/formats";
export function Details({
  item,
  onClose,
  onPlay,
}: {
  item: Media;
  onClose: () => void;
  onPlay: (m: Media, start?: number) => void;
}) {
  const { items, sources, settings, epg, patch, load } = useStore();
  const latest = items.find((m) => m.id === item.id) || item;
  const [season, setSeason] = useState(latest.season || 1),
    [notice, setNotice] = useState(""),
    [candidates, setCandidates] = useState<any[]>([]),
    [busy, setBusy] = useState(false);
  const related = useMemo(
    () =>
      items
        .filter(
          (m) =>
            m.sourceId === latest.sourceId &&
            m.series === (latest.series || latest.title) &&
            m.episode,
        )
        .sort(
          (a, b) =>
            (a.season || 0) - (b.season || 0) ||
            (a.episode || 0) - (b.episode || 0),
        ),
    [items, latest.title, latest.series],
  );
  const source = sources.find((s) => s.id === latest.sourceId);
  useEffect(() => {
    if (
      !source ||
      !supportsMetadata(source) ||
      latest.kind === "live" ||
      Date.now() - (latest.metadataChecked || 0) < 3600000
    )
      return;
    let cancelled = false;
    setBusy(true);
    void sourceMetadata(source, latest)
      .then((changes) => {
        if (!cancelled)
          return patch(
            latest,
            Object.fromEntries(
              Object.entries(changes).filter(([, v]) => v !== undefined),
            ),
          );
      })
      .catch(() => {
        if (!cancelled) void patch(latest, { metadataChecked: Date.now() });
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);
  const guideIndex = useMemo(
    () => epgIndex(epg, settings.epgShift),
    [epg, settings.epgShift],
  );
  const guide = currentNext(channelProgrammes(guideIndex, latest));
  const save = async (changes: Partial<Media>) => {
    const clean = Object.fromEntries(
      Object.entries(changes).filter(([, v]) => v !== undefined),
    );
    await patch(latest, clean);
  };
  return (
    <div className="modal-backdrop">
      <article
        className="modal details-modal"
        role="dialog"
        aria-label={latest.title}
      >
        {latest.banner && (
          <img className="details-backdrop" src={latest.banner} alt="" />
        )}
        <button className="close" autoFocus onClick={onClose}>
          ← Voltar
        </button>
        <div className="details-top">
          <div className="details-poster">
            {latest.image ? <PosterImage url={latest.image} /> : <span>▶</span>}
          </div>
          <div>
            <span className="eyebrow">
              {latest.kind === "movie"
                ? "FILME"
                : latest.kind === "series"
                  ? "SÉRIE"
                  : "TV AO VIVO"}{" "}
              · {latest.category}
            </span>
            <h1>{latest.title}</h1>
            <p className="details-meta">
              {[
                latest.year,
                latest.duration
                  ? `${Math.round(latest.duration / 60000)} min`
                  : null,
                latest.ageRating,
                latest.rating ? `${latest.rating.toFixed(1)} / 10` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {latest.genre && <p>{latest.genre}</p>}
            <p>
              {latest.description ||
                (busy
                  ? "Carregando detalhes da fonte…"
                  : "Sinopse não fornecida pela fonte.")}
            </p>
            {latest.director && (
              <p>
                <b>Direção:</b> {latest.director}
              </p>
            )}
            {!!latest.cast?.length && (
              <p>
                <b>Elenco:</b> {latest.cast.join(", ")}
              </p>
            )}
            <div className="actions">
              {latest.trailer &&
                /^https?:\/\/.*\.(mp4|m3u8|ts|mpd)(?:[?#]|$)/i.test(
                  latest.trailer,
                ) && (
                  <button
                    onClick={() =>
                      onPlay(
                        {
                          ...latest,
                          id: latest.id + ":trailer",
                          title: latest.title + " · Trailer",
                          url: latest.trailer,
                          position: 0,
                          watched: false,
                        },
                        0,
                      )
                    }
                  >
                    ▶ Trailer
                  </button>
                )}
              {latest.url && (
                <>
                  {!!latest.position &&
                    !latest.watched &&
                    latest.kind !== "live" && (
                      <button
                        className="primary"
                        onClick={() => onPlay(latest)}
                      >
                        Continuar de onde parou
                      </button>
                    )}
                  <button
                    className={latest.position ? "" : "primary"}
                    onClick={() => onPlay(latest, 0)}
                  >
                    {latest.position && latest.kind !== "live"
                      ? "Assistir do início"
                      : "▶ Assistir"}
                  </button>
                </>
              )}
              <button
                onClick={() => patch(latest, { favorite: !latest.favorite })}
              >
                {latest.favorite ? "★ Remover favorito" : "☆ Favoritar"}
              </button>
            </div>
            <p>
              Formato fornecido:{" "}
              {formatsFor(latest)
                .filter((f) => f !== "auto")
                .map((f) => formatLabels[f])
                .join(", ") || "identificação automática pelo player"}
            </p>
            {!latest.url && latest.kind !== "series" && (
              <p>A fonte não forneceu uma URL de reprodução para este item.</p>
            )}
          </div>
        </div>
        {latest.kind === "live" && (
          <section>
            <h2>{guide.current?.title || "Programação indisponível"}</h2>
            <p>A seguir: {guide.next?.title || "Programação indisponível"}</p>
            <label>
              Associar EPG
              <select
                value={latest.tvgId || ""}
                onChange={(e) => patch(latest, { tvgId: e.target.value })}
              >
                <option value="">Sem associação</option>
                {[
                  ...new Set(
                    epg
                      .filter((p) => p.sourceId === latest.sourceId)
                      .map((p) => p.channel),
                  ),
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </section>
        )}
        {latest.kind === "series" && !latest.episode && (
          <section>
            <h2>Temporadas e episódios</h2>
            {source?.type === "xtream" && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const rows = await episodes(source, latest);
                    const old = new Map(items.map((m) => [m.id, m]));
                    await db.media.bulkPut(
                      rows.map((m) => ({
                        ...m,
                        ...(old.get(m.id)
                          ? {
                              favorite: old.get(m.id)?.favorite,
                              position: old.get(m.id)?.position,
                              watched: old.get(m.id)?.watched,
                              lastWatched: old.get(m.id)?.lastWatched,
                            }
                          : {}),
                      })),
                    );
                    await load();
                    setSeason(rows[0]?.season || 1);
                  } catch {
                    setNotice("A fonte não disponibilizou episódios.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Atualizar episódios
              </button>
            )}
            {related.length ? (
              <>
                <label>
                  Temporada
                  <select
                    value={season}
                    onChange={(e) => setSeason(+e.target.value)}
                  >
                    {[...new Set(related.map((m) => m.season))].map((n) => (
                      <option key={n} value={n}>
                        Temporada {n}
                      </option>
                    ))}
                  </select>
                </label>
                {related
                  .filter((m) => m.season === season)
                  .map((m) => (
                    <div className="episode" key={m.id}>
                      <div>
                        {m.image && (
                          <div className="episode-image">
                            <PosterImage url={m.image} />
                          </div>
                        )}
                        <strong>
                          {m.watched ? "✓ " : ""}E{m.episode} · {m.title}
                        </strong>
                        {m.description && <p>{m.description}</p>}
                        {m.duration && (
                          <small>{Math.round(m.duration / 60000)} min</small>
                        )}
                        {m.position && m.duration && (
                          <progress max={m.duration} value={m.position} />
                        )}
                      </div>
                      <div className="actions">
                        {m.position && !m.watched && (
                          <button onClick={() => onPlay(m)}>
                            Continuar episódio
                          </button>
                        )}
                        <button onClick={() => onPlay(m, 0)}>
                          {m.position
                            ? "Assistir do início"
                            : "▶ Assistir episódio"}
                        </button>
                        <button
                          onClick={() =>
                            patch(m, {
                              watched: !m.watched,
                              position: !m.watched ? 0 : m.position,
                            })
                          }
                        >
                          {m.watched
                            ? "Marcar não assistido"
                            : "Marcar assistido"}
                        </button>
                      </div>
                    </div>
                  ))}
              </>
            ) : (
              <p>A fonte ainda não forneceu episódios estruturados.</p>
            )}
          </section>
        )}
        <section>
          <h3>Biblioteca</h3>
          <div className="actions">
            {latest.lastWatched && (
              <button
                onClick={() =>
                  patch(latest, {
                    position: 0,
                    lastWatched: undefined,
                    watched: false,
                  })
                }
              >
                Remover histórico
              </button>
            )}
            <button onClick={() => patch(latest, { watched: !latest.watched })}>
              {latest.watched ? "Marcar não assistido" : "Marcar assistido"}
            </button>
          </div>
          <label>
            Classificação
            <select
              value={latest.kind}
              onChange={(e) =>
                patch(latest, { kind: e.target.value as Media["kind"] })
              }
            >
              <option value="live">TV ao vivo</option>
              <option value="movie">Filme</option>
              <option value="series">Série</option>
            </select>
          </label>
        </section>
        {latest.kind !== "live" && (
          <section>
            <h3>Informações adicionais</h3>
            <div className="actions">
              {source && supportsMetadata(source) && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await save(await sourceMetadata(source, latest));
                      setNotice("Metadados da fonte atualizados.");
                    } catch {
                      setNotice("Metadados indisponíveis nesta fonte.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Atualizar detalhes da fonte
                </button>
              )}
              {settings.tmdbEnabled && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setCandidates(await searchMetadata(latest, settings));
                      setNotice(
                        "Escolha a correspondência correta. Nenhum título é associado automaticamente.",
                      );
                    } catch (error) {
                      setNotice(
                        error instanceof Error
                          ? error.message
                          : "Pesquisa indisponível",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Pesquisar metadados no TMDB
                </button>
              )}
            </div>
            {candidates.map((c) => (
              <button
                className="metadata-candidate"
                key={c.id}
                onClick={async () => {
                  try {
                    const info = await tmdbDetails(c.id, c.type, settings);
                    const changes = Object.fromEntries(
                      Object.entries(info).filter(
                        ([key]) => !latest[key as keyof Media],
                      ),
                    );
                    await save(changes);
                    setCandidates([]);
                    setNotice("Metadados adicionais associados.");
                  } catch {
                    setNotice("Não foi possível carregar os metadados.");
                  }
                }}
              >
                {c.title} {c.year}
              </button>
            ))}
          </section>
        )}
        <p role="status">{notice}</p>
      </article>
    </div>
  );
}
