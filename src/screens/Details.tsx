import { TVSelect } from "../components/TVSelect";
import { epgIndex, channelProgrammes, currentNext } from "../epg/association";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Media } from "../models";
import { useStore } from "../app/store";
import { useShallow } from "zustand/react/shallow";
import { itemById } from "../app/itemIndex";
import { db } from "../database/db";
import { PosterImage } from "../components/PosterImage";
import { withTmdb } from "../services/tmdbSync";
import { tmdbMetadata } from "../services/automaticMetadata";
import { imageFailed } from "../cache/images";
import { usablePoster } from "../services/artwork";

import {
  supportsMetadata,
  sourceEpisodes,
  sourceMetadata,
  TMDB_AGE_RATING_VERSION,
  tmdbDetails,
  tmdbSeasonImages,
} from "../services/metadata";
import { brazilianAgeRating } from "../models/ageRating";
import { nowNext } from "../epg/xmltv";
import { formatsFor, formatLabels } from "../player/formats";
export function Details({
  item,
  sharedPosters,
  onClose,
  onPlay,
}: {
  item: Media;
  sharedPosters: ReadonlySet<string>;
  onClose: () => void;
  onPlay: (m: Media, start?: number) => void;
}) {
  const { items, sources, settings, epg, patch, ensureEpisodes } = useStore(
    useShallow((s) => ({
      items: s.items, sources: s.sources, settings: s.settings, epg: s.epg, patch: s.patch,
      ensureEpisodes: s.ensureEpisodes,
    })),
  );
  const latest = withTmdb(itemById(items, item.id) || item, settings.tmdbEnabled);
  const cover = usablePoster(latest.image, latest.title, sharedPosters) ||
    usablePoster(item.image, item.title, sharedPosters);
  const [episodePage, setEpisodePage] = useState(0);
  const episodeSection = useRef<HTMLElement>(null);
  const changeEpisodePage = (page: number) => {
    setEpisodePage(page);
    requestAnimationFrame(() => episodeSection.current
      ?.querySelector<HTMLButtonElement>(".episode button:not(:disabled)")
      ?.focus());
  };
  // Episódios ficam fora da abertura do app: são lidos do banco ao abrir a série.
  const [episodesReady, setEpisodesReady] = useState(latest.kind !== "series");
  useEffect(() => {
    if (latest.kind !== "series") return;
    let alive = true;
    setEpisodesReady(false);
    void ensureEpisodes(latest)
      .catch(() => {})
      .finally(() => { if (alive) setEpisodesReady(true); });
    return () => { alive = false; };
  }, [item.id]);
  const [season, setSeason] = useState(latest.season || 1),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const related = useMemo(
    () =>
      items
        .filter(
          (m) =>
            m.kind === "series" &&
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
      latest.sourceId,
    ],
  );
  const episodeImageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const episode of related) {
      if (episode.image) {
        counts.set(episode.image, (counts.get(episode.image) ?? 0) + 1);
      }
    }
    return counts;
  }, [related]);
  const [seasonArtwork, setSeasonArtwork] = useState<{
    key: string;
    images: Map<number, string>;
  }>();
  const tmdbId = latest.kind === "series" && !latest.episode ? latest.tmdb?.id : undefined;
  const seasonKey = `${tmdbId}:${season}`;
  const seasonCache = useRef(new Map<string, Map<number, string>>());
  useEffect(() => {
    if (!settings.tmdbEnabled || !settings.tmdbToken.trim() || !tmdbId) return;
    const cached = seasonCache.current.get(seasonKey);
    if (cached) {
      setSeasonArtwork({ key: seasonKey, images: cached });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    void tmdbSeasonImages(tmdbId, season, settings.tmdbToken, controller.signal)
      .then((images) => {
        if (!controller.signal.aborted) {
          seasonCache.current.set(seasonKey, images);
          setSeasonArtwork({ key: seasonKey, images });
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [settings.tmdbEnabled, settings.tmdbToken, tmdbId, season, seasonKey]);
  const source = sources.find((s) => s.id === latest.sourceId);
  useEffect(() => {
    const failedCover = cover && imageFailed(cover) ? cover : undefined;
    if (
      !source ||
      !supportsMetadata(source) ||
      latest.kind === "live" ||
      latest.kind === "unknown" ||
      (latest.metadataSource === "provider" && !failedCover &&
        Date.now() - (latest.metadataChecked || 0) < 3600000)
    )
      return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    setBusy(true);
    const rejected = failedCover ? new Set([...sharedPosters, failedCover]) : sharedPosters;
    void sourceMetadata(source, latest, rejected, controller.signal)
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
        clearTimeout(timeout);
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [item.id]);
  useEffect(() => {
    if (!settings.tmdbEnabled || !settings.tmdbToken.trim() || latest.tmdb?.id ||
        latest.episode || (latest.kind !== "movie" && latest.kind !== "series")) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    void tmdbMetadata(latest, settings, controller.signal)
      .then((tmdb) => {
        if (tmdb && !controller.signal.aborted) return patch(latest, { tmdb });
      })
      .catch(() => {})
      .finally(() => clearTimeout(timeout));
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [item.id, latest.providerTmdbId, settings.tmdbEnabled, settings.tmdbToken]);
  useEffect(() => {
    // Itens associados ao TMDB antes da classificação indicativa existir: completa só esse dado.
    const tmdb = latest.tmdb;
    if (!settings.tmdbEnabled || !settings.tmdbToken.trim() || !tmdb?.id ||
        tmdb.ageRatingVersion === TMDB_AGE_RATING_VERSION || latest.episode ||
        (latest.kind !== "movie" && latest.kind !== "series")) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    void tmdbDetails(tmdb.id, latest.kind === "series" ? "tv" : "movie", settings, controller.signal)
      .then((details) => {
        if (!controller.signal.aborted)
          return patch(latest, { tmdb: { ...tmdb, ageRating: details.ageRating, ageRatingVersion: details.ageRatingVersion } });
      })
      .catch(() => {})
      .finally(() => clearTimeout(timeout));
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [item.id, latest.tmdb?.id, settings.tmdbEnabled, settings.tmdbToken]);
  const ageRating = brazilianAgeRating(latest.ageRating);
  const refreshEpisodes = async (signal?: AbortSignal, manageBusy = true) => {
    if (!source || !supportsMetadata(source)) return;
    if (manageBusy) setBusy(true);
    try {
      const rows = await sourceEpisodes(source, latest, signal);
      if (signal?.aborted) return;
      const old = new Map(useStore.getState().items.map((m) => [m.id, m]));
      const byUrl = new Map(
        related.filter((m) => m.url).map((m) => [m.url, m]),
      );
      const episodeKey = (media: Media) => `${media.season}:${media.episode}`;
      const uniqueEpisodes = (items: Media[]) => {
        const result = new Map<string, Media | null>();
        for (const media of items) {
          const key = episodeKey(media);
          result.set(key, result.has(key) ? null : media);
        }
        return result;
      };
      const existingEpisodes = uniqueEpisodes(related);
      const updatedEpisodes = uniqueEpisodes(rows);
      const next = rows.map((m) => {
        const previous = old.get(m.id) || byUrl.get(m.url) ||
          (updatedEpisodes.get(episodeKey(m)) ? existingEpisodes.get(episodeKey(m)) : undefined);
        return {
          ...m,
          ...(previous
            ? {
                id: previous.id,
                url: m.url || previous.url,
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
    } catch {
      if (!signal?.aborted) setNotice(
        "Não foi possível atualizar os episódios. Os dados salvos foram mantidos.",
      );
    } finally {
      if (manageBusy && !signal?.aborted) setBusy(false);
    }
  };
  useEffect(() => {
    if (
      latest.kind !== "series" ||
      latest.episode ||
      !source ||
      !supportsMetadata(source) ||
      !episodesReady ||
      related.length
    )
      return;
    const controller = new AbortController();
    void refreshEpisodes(controller.signal);
    return () => controller.abort();
  }, [item.id, episodesReady]);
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
  const refreshDetails = async (includeEpisodes = false) => {
    if (!source) return;
    setNotice("");
    setBusy(true);
    const rejected = cover && imageFailed(cover)
      ? new Set([...sharedPosters, cover]) : sharedPosters;
    try {
      const [metadata] = await Promise.allSettled([
        sourceMetadata(source, latest, rejected, undefined, true).then(async (changes) => {
          await save(changes);
          return changes;
        }),
        includeEpisodes ? refreshEpisodes(undefined, false) : undefined,
      ]);
      if (metadata.status === "rejected")
        setNotice("Não foi possível atualizar os detalhes da fonte.");
      else if (!metadata.value.image && (!cover || rejected.has(cover)))
        setNotice("A fonte não retornou uma capa válida para este título.");
      else if (!includeEpisodes)
        setNotice("Metadados da fonte atualizados.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <article
        className={`modal details-modal ${latest.kind === "series" && !latest.episode ? "series-details" : ""}`}
        role="dialog"
        aria-label={latest.title}
        onKeyDown={(e) => {
          if (latest.kind !== "series" || latest.episode ||
              (e.key !== "ArrowUp" && e.key !== "ArrowDown") ||
              !(e.target instanceof HTMLElement) || !e.currentTarget.contains(e.target)) return;
          const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), a[href]",
          )).filter((control) => control.getClientRects().length > 0);
          const index = controls.indexOf(e.target);
          if (index < 0) return;
          e.preventDefault();
          e.stopPropagation();
          controls[index + (e.key === "ArrowDown" ? 1 : -1)]?.focus({ preventScroll: true });
        }}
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
              {cover ? (
                <PosterImage url={cover} />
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
                {ageRating && (
                  <span
                    className={`age-rating age-rating-${ageRating}`}
                    role="img"
                    aria-label={ageRating === "L" ? "Livre para todos os públicos" : `Não recomendado para menores de ${ageRating} anos`}
                  >
                    {ageRating}
                  </span>
                )}
                {[
                  latest.year,
                  latest.duration
                    ? `${Math.round(latest.duration / 60000)} min`
                    : null,
                  ageRating ? null : latest.ageRating,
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
              <div className="actions" onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
                const index = buttons.indexOf(event.target as HTMLButtonElement);
                if (index < 0) return;
                event.preventDefault();
                event.stopPropagation();
                const next = index + (event.key === "ArrowRight" ? 1 : -1);
                (buttons[next] || buttons[index]).focus({ preventScroll: true });
              }}>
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
                          data-initial-focus
                          className="primary"
                          onClick={() => onPlay(latest)}
                        >
                          Continuar de onde parou
                        </button>
                      )}
                    <button
                      data-initial-focus={!latest.position || latest.watched || latest.kind === "live" ? "" : undefined}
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
                <button onClick={() => patch(latest, { watched: !latest.watched })}>
                  {latest.watched ? "Marcar não assistido" : "Marcar assistido"}
                </button>
                {latest.kind !== "live" && (latest.kind !== "series" || latest.episode) &&
                  source && supportsMetadata(source) && (
                  <button disabled={busy} onClick={() => void refreshDetails()}>
                    Atualizar detalhes da fonte
                  </button>
                )}
                {latest.lastWatched && (
                  <button
                    onClick={() =>
                      patch(latest, { position: 0, lastWatched: undefined, watched: false })
                    }
                  >
                    Remover histórico
                  </button>
                )}
              </div>
              {notice && <p role="status">{notice}</p>}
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
            <section ref={episodeSection}>
              {source && supportsMetadata(source) && (
                <button
                  disabled={busy}
                  onClick={() => void refreshDetails(true)}
                >
                  Atualizar dados e episódios
                </button>
              )}
              <h2>Temporadas e episódios</h2>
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
                    .map((m) => {
                      const tmdbImage = settings.tmdbEnabled && seasonArtwork?.key === seasonKey
                        ? seasonArtwork?.images.get(m.episode!)
                        : undefined;
                      const image = tmdbImage ||
                        (m.image && episodeImageCounts.get(m.image) === 1
                          ? usablePoster(m.image, m.title, sharedPosters) : undefined);
                      return (
                      <div className="episode" key={m.id}>
                        <div className="episode-summary">
                          {image && (
                            <div className="episode-image">
                              <PosterImage url={image} />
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
                      );
                    })}
                  {related.filter((m) => m.season === season).length > 20 && (
                    <div className="actions episode-pages">
                      <button
                        disabled={!episodePage}
                        onClick={() => changeEpisodePage(episodePage - 1)}
                      >
                        Episódios anteriores
                      </button>
                      <span>Página {episodePage + 1}</span>
                      <button
                        disabled={
                          (episodePage + 1) * 20 >=
                          related.filter((m) => m.season === season).length
                        }
                        onClick={() => changeEpisodePage(episodePage + 1)}
                      >
                        Próximos episódios
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p>{episodesReady ? "A fonte ainda não forneceu episódios estruturados." : "Carregando episódios…"}</p>
              )}
            </section>
          )}
        </div>
      </article>
    </div>
  );
}
