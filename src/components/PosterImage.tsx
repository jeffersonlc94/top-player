import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  cachedImage,
  imageCacheRevision,
  invalidateImage,
  markImageFailed,
  markImageLoaded,
  subscribeImageCache,
} from "../cache/images";
import { useStore } from "../app/store";

type Attempt = { url: string; revision: number; retry: number };
export const PausePosterLoading = createContext(false);

export function PosterImage({ url }: { url: string }) {
  const paused = useContext(PausePosterLoading);
  const ref = useRef<HTMLImageElement>(null);
  const [resolved, setResolved] = useState<{ attempt: Attempt; src: string }>();
  const [failed, setFailed] = useState<Attempt>();
  const [retried, setRetried] = useState<Attempt>();
  const revision = useSyncExternalStore(
    subscribeImageCache,
    imageCacheRevision,
  );
  const cacheMB = useStore((s) => s.settings.cacheMB);
  const retry = retried?.url === url && retried.revision === revision ? 1 : 0;

  useEffect(() => {
    if (paused) return;
    const attempt = { url, revision, retry };
    let objectUrl: string | undefined;
    let observer: IntersectionObserver | undefined;
    let loading: AbortController | undefined;
    let settled = false;
    let disposed = false;
    const start = () => {
      if (settled || loading || disposed) return;
      const controller = new AbortController();
      loading = controller;
      void cachedImage(
        url,
        controller.signal,
        Math.min(cacheMB * 0.25, 8) * 1048576,
      )
        .then((blob) => {
          if (controller.signal.aborted) return;
          settled = true;
          observer?.disconnect();
          objectUrl = URL.createObjectURL(blob);
          setFailed((previous) =>
            previous === attempt ? undefined : previous,
          );
          setResolved({ attempt, src: objectUrl });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          settled = true;
          observer?.disconnect();
          setResolved({ attempt, src: url });
        });
    };
    if (typeof IntersectionObserver === "function" && ref.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) start();
          else if (!settled) {
            loading?.abort();
            loading = undefined;
          }
        },
        { rootMargin: "60px" },
      );
      observer.observe(ref.current);
    } else start();
    return () => {
      disposed = true;
      loading?.abort();
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, cacheMB, revision, retry, paused]);

  useEffect(() => {
    if (
      paused ||
      !failed ||
      failed.retry ||
      failed.url !== url ||
      failed.revision !== revision
    )
      return;
    const timer = setTimeout(() => setRetried(failed), 2000);
    return () => clearTimeout(timer);
  }, [failed, url, revision, paused]);

  const current =
    !paused &&
    resolved?.attempt.url === url &&
    resolved.attempt.revision === revision &&
    resolved.attempt.retry === retry
      ? resolved
      : undefined;
  const unavailable = !!current && failed === current.attempt;
  return (
    <>
      <img
        ref={ref}
        src={unavailable ? undefined : current?.src}
        loading="lazy"
        referrerPolicy="no-referrer"
        alt=""
        style={{ visibility: current && !unavailable ? "visible" : "hidden" }}
        onLoad={() => {
          if (current) markImageLoaded(url);
        }}
        onError={() => {
          if (!current || unavailable) return;
          if (current.src !== url) {
            void invalidateImage(url).catch(() => {});
            setResolved({ attempt: current.attempt, src: url });
          } else {
            if (retry) markImageFailed(url);
            setFailed(current.attempt);
          }
        }}
      />
      {unavailable && (
        <span className="poster-unavailable" aria-label="Capa indisponível">
          ▶
        </span>
      )}
    </>
  );
}
