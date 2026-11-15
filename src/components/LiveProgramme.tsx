import { useEffect, useState } from "react";
import { useStore } from "../app/store";
import { currentNext } from "../epg/association";
import { useVisibleEpg } from "../epg/repository";
import { shortEpg } from "../epg/short";
import type { Media } from "../models";

export function LiveProgramme({ channel }: { channel: Media }) {
  const shift = useStore((state) => state.settings.epgShift);
  const source = useStore((state) => state.sources.find((item) => item.id === channel.sourceId));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const windowStart = Math.floor(now / 1800000) * 1800000;
  const guide = useVisibleEpg([channel], windowStart, windowStart + 1800000, shift);
  const { current } = currentNext(guide.rows.get(channel.id) || [], now);
  useEffect(() => {
    if (source && !guide.loading && !current)
      void shortEpg(source, channel);
  }, [source, channel, guide.loading, current?.id, windowStart]);
  return <p className="player-programme">{current?.title || (
    guide.loading ? "Carregando programação…" : "Programação indisponível"
  )}</p>;
}
