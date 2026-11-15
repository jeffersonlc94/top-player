import { useEffect, useState } from "react";
import type { Settings } from "../models";

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeFormats = {
  "24h": new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
  "12h": new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }),
};

export function HeaderClock({ format }: { format: Settings["clockFormat"] }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      timer = setTimeout(update, 60000 - (time % 60000));
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return (
    <time className="header-clock" dateTime={new Date(now).toISOString()}>
      <span>{timeFormats[format].format(now)}</span>
      <span>{dateFormat.format(now)}</span>
    </time>
  );
}
