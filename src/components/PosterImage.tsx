import { useEffect, useRef, useState } from "react";
import { cachedImage } from "../cache/images";
import { useStore } from "../app/store";
export function PosterImage({ url }: { url: string }) {
  const ref = useRef<HTMLImageElement>(null),
    [src, setSrc] = useState<string>();
  const cacheMB = useStore((s) => s.settings.cacheMB);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined,
      started = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        observer.disconnect();
        void cachedImage(
          url,
          controller.signal,
          Math.min(cacheMB * 0.5, 40) * 1048576,
        )
          .then((blob) => {
            if (!controller.signal.aborted) {
              objectUrl = URL.createObjectURL(blob);
              setSrc(objectUrl);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted && /^https?:\/\//i.test(url))
              setSrc(url);
          });
      },
      { rootMargin: "200px" },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      controller.abort();
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, cacheMB]);
  return (
    <img
      ref={ref}
      src={src}
      loading="lazy"
      referrerPolicy="no-referrer"
      alt=""
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}
