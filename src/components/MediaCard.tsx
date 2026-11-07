import { memo } from "react";
import type { Media } from "../models";
import { PosterImage } from "./PosterImage";
export const MediaCard = memo(function MediaCard({
  item,
  onSelect,
}: {
  item: Media;
  onSelect: (m: Media) => void;
}) {
  return (
    <button
      data-media-id={item.id}
      title={item.title}
      className={`card ${item.kind === "live" ? "channel" : ""}`}
      onClick={() => onSelect(item)}
    >
      <div className="poster">
        {item.image ? (
          <PosterImage url={item.image} />
        ) : (
          <span className="monogram">
            {item.kind === "live" ? "◉" : item.title.slice(0, 2).toUpperCase()}
          </span>
        )}
        <span className="badge">
          {item.favorite ? "★ " : ""}
          {item.kind === "live"
            ? "AO VIVO"
            : item.kind === "movie"
              ? "FILME"
              : item.kind === "series"
                ? "SÉRIE"
                : "NÃO IDENTIFICADO"}
        </span>
        {!!item.position && !!item.duration && (
          <progress max={item.duration} value={item.position} />
        )}
      </div>
      <strong>
        {item.episode && item.series
          ? `${item.series} · S${item.season} E${item.episode}`
          : item.title}
      </strong>
      <small>
        {item.category}
        {item.watched ? " · Assistido" : ""}
      </small>
    </button>
  );
});
