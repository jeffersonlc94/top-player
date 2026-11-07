import { TVSelect } from "../components/TVSelect";
import { epgIndex, channelProgrammes, currentNext } from "../epg/association";
import { useEffect, useMemo, useState } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { PosterImage } from "../components/PosterImage";

import {
  supportsMetadata,
  sourceEpisodes,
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
  const { items, sources, settings, epg, patch } = useStore();
  const latest = items.find((m) => m.id === item.id) || item;
  const [episodePage, setEpisodePage] = useState(0);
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
            (m.seriesId
              ? m.seriesId === (latest.seriesId || latest.id)
              : m.series === (latest.series || latest.title) &&
                m.category === latest.category) &&
            m.episode,
        )
        .sort(
          (a, b) =>
            (a.season || 0) - (b.season || 0) ||
            (a.episode || 0) - (b.episode || 0),
        ),
    [
      items,
      latest.title,
      latest.series,
      latest.seriesId,
      latest.id,
      latest.category,
    ],
  );
  const source = sources.find((s) => s.id === latest.sourceId);
  useEffect(() => {
    if (
      !source ||
      !supportsMetadata(source) ||
      latest.kind === "live" ||
      latest.kind === "unknown" ||
      (latest.metadataSource === "provider" &&
        Date.now() - (latest.metadataChecked || 0) < 3600000)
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
        if (!cancelled)
          setNotice(
            "Detalhes da fonte indisponíveis no momento. Nova tentativa ao reabrir.",
          );
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);
  const refreshEpisodes = async () => {
    if (!source || !supportsMetadata(source)) return;
    setBusy(true);
    try {
      const rows = await sourceEpisodes(source, latest);
      const old = new Map(useStore.getState().items.map((m) => [m.id, m]));
      const byUrl = new Map(
        related.filter((m) => m.url).map((m) => [m.url, m]),
      );
      const next = rows.map((m) => {
        const previous = old.get(m.id) || byUrl.get(m.url);
        return {
          ...m,
          ...(previous
            ? {
                id: previous.id,
                favorite: previous.favorite,
                position: previous.position,
                watched: previous.watched,
                lastWatched: previous.lastWatched,
              }
            : {}),
        };
      });
      await db.media.bulkPut(next);
      const merged = new Map(useStore.getState().items.map((m) => [m.id, m]));
      next.forEach((m) => merged.set(m.id, m));
      useStore.setState({ items: [...merged.values()] });
      setSeason((previous) =>
        next.some((m) => m.season === previous)
          ? previous
          : next[0]?.season || 1,
      );
      if (!rows.length) setNotice("A fonte não disponibilizou episódios.");
      else
        sessionStorage.setItem(
          "episodes-updated:" + latest.id,
          String(Date.now()),
        );
    } catch {
      setNotice(
        "Não foi possível atualizar os episódios. Os dados salvos foram mantidos.",
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (
      latest.kind !== "series" ||
      latest.episode ||
      !source ||
      !supportsMetadata(source)
    )
      return;
    // Refresh on opening, at most once per hour; existing episodes remain usable.
    const key = "episodes-updated:" + latest.id;
    if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 3600000) return;
    void refreshEpisodes();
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
        className={`modal details-modal ${latest.kind === "series" && !latest.episode ? "series-details" : ""}`}
        role="dialog"
        aria-label={latest.title}
      >
        {latest.banner && (
          <img className="details-backdrop" src={latest.banner} alt="" />
        )}
        <div className="details-header">
          <button className="close" onClick={onClose}>
            ← Voltar
          </button>
          <div className="details-top">
            <div className="details-poster">
              {latest.image ? (
                <PosterImage url={latest.image} />
              ) : (
                <span>▶</span>
              )}
            </div>
            <div>
              <span className="eyebrow">
                {latest.kind === "movie"
                  ? "FILME"
                  : latest.kind === "series"
                    ? "SÉRIE"
                    : latest.kind === "live"
                      ? "TV AO VIVO"
                      : "NÃO IDENTIFICADO"}{" "}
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
                      data-initial-focus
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
                <p>
                  A fonte não forneceu uma URL de reprodução para este item.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="details-body">
          {latest.kind === "live" && (
            <section>
              <h2>{guide.current?.title || "Programação indisponível"}</h2>
              <p>A seguir: {guide.next?.title || "Programação indisponível"}</p>
              <label>
                Associar EPG
                <TVSelect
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
                </TVSelect>
              </label>
            </section>
          )}
          {latest.kind === "series" && !latest.episode && (
            <section>
              <h2>Temporadas e episódios</h2>
              {source && supportsMetadata(source) && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    await refreshEpisodes();
                  }}
                >
                  Atualizar episódios
                </button>
              )}
              {related.length ? (
                <>
                  <label>
                    Temporada
                    <TVSelect
                      value={season}
                      onChange={(e) => {
                        setSeason(+e.target.value);
                        setEpisodePage(0);
                      }}
                    >
                      {[...new Set(related.map((m) => m.season))].map((n) => (
                        <option key={n} value={n}>
                          Temporada {n}
                        </option>
                      ))}
                    </TVSelect>
                  </label>
                  {related
                    .filter((m) => m.season === season)
                    .slice(episodePage * 20, (episodePage + 1) * 20)
                    .map((m) => (
                      <div className="episode" key={m.id}>
                        <div className="episode-summary">
                          {m.image && (
                            <div className="episode-image">
                              <PosterImage url={m.image} />
                            </div>
                          )}
                          <div className="episode-copy">
                            <strong>
                              {m.watched ? "✓ " : ""}E{m.episode} · {m.title}
                            </strong>
                            {m.description && <p>{m.description}</p>}
                            {m.duration && (
                              <small>
                                {Math.round(m.duration / 60000)} min
                              </small>
                            )}
                            {m.position && m.duration && (
                              <progress max={m.duration} value={m.position} />
                            )}
                          </div>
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
                  {related.filter((m) => m.season === season).length > 20 && (
                    <div className="actions episode-pages">
                      <button
                        disabled={!episodePage}
                        onClick={() => setEpisodePage((p) => p - 1)}
                      >
                        Episódios anteriores
                      </button>
                      <span>Página {episodePage + 1}</span>
                      <button
                        disabled={
                          (episodePage + 1) * 20 >=
                          related.filter((m) => m.season === season).length
                        }
                        onClick={() => setEpisodePage((p) => p + 1)}
                      >
                        Próximos episódios
                      </button>
                    </div>
                  )}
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
              <button
                onClick={() => patch(latest, { watched: !latest.watched })}
              >
                {latest.watched ? "Marcar não assistido" : "Marcar assistido"}
              </button>
            </div>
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
        </div>
      </article>
    </div>
  );
}
