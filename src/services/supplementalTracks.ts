import { useEffect, useMemo, useState } from "react";
import type { Media } from "../models";
import { matchFileTracks, type TrackBinding } from "../player/probeMatching";
import { languageCode, languageName, type Track } from "../player/tracks";
import { probeVideoHeader } from "../player/videoHeaderProbe";
import { withRequestTimeout } from "../security/urls";
const requests = new Map<
  string,
  { expires: number; promise: Promise<TrackBinding[]> }
>();
export function useSupplementalTracks(
  item: Media,
  url: string,
  tracks: Track[],
  duration: number,
  enabled: boolean,
) {
  const signature = JSON.stringify(
    tracks.map(
      ({ type, index, language, codec, channels, sampleRate, pid }) => ({
        type,
        index,
        language,
        codec,
        channels,
        sampleRate,
        pid,
      }),
    ),
  );
  const key = JSON.stringify([item.sourceId, url, duration, signature]);
  const [result, setResult] = useState<{
      key: string;
      bindings: TrackBinding[];
    }>(),
    [status, setStatus] = useState("");
  useEffect(() => {
    if (
      !enabled ||
      !url ||
      !duration ||
      item.kind === "live" ||
      !tracks.some((t) => !t.language)
    ) {
      setStatus("");
      return;
    }
    let cancelled = false;
    setStatus("Consultando idiomas no arquivo…");
    let cached = requests.get(key);
    if (!cached || cached.expires < Date.now()) {
      const promise = withRequestTimeout(
        (signal) => probeVideoHeader(url, signal),
        undefined,
        6000,
      ).then((file) => (file ? matchFileTracks(tracks, file, duration) : []));
      cached = { expires: Date.now() + 15 * 60000, promise };
      requests.set(key, cached);
      void promise.catch(() => {
        if (requests.get(key)?.promise === promise) requests.delete(key);
      });
      if (requests.size > 64) requests.delete(requests.keys().next().value!);
    }
    void cached.promise
      .then((bindings) => {
        if (!cancelled) {
          setResult({ key, bindings });
          setStatus(
            bindings.length
              ? "Idiomas adicionais identificados na TV."
              : "O arquivo não permitiu identificar outras faixas com segurança.",
          );
        }
      })
      .catch(() => {
        if (!cancelled)
          setStatus(
            "A fonte não permitiu a leitura complementar do idioma na TV.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);
  const resolved = useMemo(
    () =>
      !enabled || result?.key !== key
        ? tracks
        : tracks.map((t) => {
            if (t.language) return t;
            const b = result.bindings.find(
              (b) => b.type === t.type && b.index === t.index,
            );
            const language = languageCode(b?.language);
            return languageName(language)
              ? {
                  ...t,
                  language,
                  label: languageName(language),
                  languageOrigin: "file" as const,
                }
              : t;
          }),
    [tracks, result, key, enabled],
  );
  return { tracks: resolved, status: enabled ? status : "" };
}
