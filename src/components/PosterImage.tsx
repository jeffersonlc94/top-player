import { useEffect, useRef, useState } from "react";
import { cachedImage } from "../cache/images";
import { useStore } from "../app/store";
export function PosterImage({ url }: { url: string }) {
  const ref = useRef<HTMLImageElement>(null),
    [resolved, setResolved] = useState<{ url: string; src: string } | null>(
      null,
    ),
    [failed, setFailed] = useState("");
  const cacheMB = useStore((s) => s.settings.cacheMB);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined,
      started = false;
    setFailed("");
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        observer.disconnect();
        void cachedImage(
          url,
          controller.signal,
          Math.min(cacheMB * 0.25, 16) * 1048576,
        )
          .then((blob) => {
            if (!controller.signal.aborted) {
              objectUrl = URL.createObjectURL(blob);
              setResolved({ url, src: objectUrl });
            }
          })
          .catch(() => {
            if (!controller.signal.aborted && /^https?:\/\//i.test(url))
              setResolved({ url, src: url });
            else if (!controller.signal.aborted) setFailed(url);
          });
      },
      { rootMargin: "150px" },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      controller.abort();
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, cacheMB]);
  return (
    <>
      <img
        ref={ref}
        src={resolved?.url === url && failed !== url ? resolved.src : undefined}
        loading="lazy"
        referrerPolicy="no-referrer"
        alt=""
        style={{
          visibility:
            resolved?.url === url && failed !== url ? "visible" : "hidden",
        }}
        onError={() => {
          if (resolved?.url === url) setFailed(url);
        }}
      />
      {failed === url && (
        <span className="poster-unavailable" aria-label="Capa indisponível">
          ▶
        </span>
      )}
    </>
  );
}
