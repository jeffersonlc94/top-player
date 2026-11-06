import { useEffect, useMemo, useState } from "react";
import type { Media } from "../models";
import type { TrackBinding } from "../player/probeMatching";
import { languageCode, languageName, type Track } from "../player/tracks";
import { deviceIdentity } from "./device";
const requests = new Map<
  string,
  { expires: number; promise: Promise<TrackBinding[]> }
>();
export function useSupplementalTracks(
  item: Media,
  url: string,
  tracks: Track[],
  duration: number,
  base: string,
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
  const key = JSON.stringify([base, item.sourceId, url, duration, signature]);
  const [result, setResult] = useState<{
      key: string;
      bindings: TrackBinding[];
    }>(),
    [status, setStatus] = useState("");
  useEffect(() => {
    if (
      !enabled ||
      !base ||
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
      const identity = deviceIdentity();
      const promise = fetch(
        new URL("/api/devices/" + identity.id + "/probe", base),
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + identity.key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sourceId: item.sourceId,
            url,
            duration,
            tracks: JSON.parse(signature),
          }),
          signal: AbortSignal.timeout(60000),
        },
      ).then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!Array.isArray(data.bindings) || data.bindings.length > 48)
          throw Error();
        return data.bindings as TrackBinding[];
      });
      cached = { expires: Date.now() + 15 * 60000, promise };
      requests.set(key, cached);
      if (requests.size > 64) requests.delete(requests.keys().next().value!);
    }
    void cached.promise
      .then((bindings) => {
        if (!cancelled) {
          setResult({ key, bindings });
          setStatus(
            bindings.length
              ? "Idiomas adicionais lidos do arquivo pelo painel local."
              : "O arquivo não permitiu identificar outras faixas com segurança.",
          );
        }
      })
      .catch(() => {
        if (!cancelled)
          setStatus(
            "Consulta complementar indisponível. Faixas do player preservadas.",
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
