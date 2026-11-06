import { useEffect, useRef } from "react";
import { useStore } from "../app/store";
import { imageCacheManager, cachedImage } from "../cache/images";
import { deviceIdentity } from "./device";

/** Two disk-cache workers on the PC; pause prefetch while video is playing. */
export function useArtworkCache(playing: boolean) {
  const playback = useRef(playing);
  playback.current = playing;
  useEffect(() => {
    let stopped = false,
      sent = new Set<string>();
    const run = async () => {
      const state = useStore.getState(),
        base = state.settings.managerUrl;
      imageCacheManager(base);
      if (!state.settingsReady || stopped) return;
      // Keep the playback pause heartbeat alive even during catalogue loading.
      if (state.catalogLoading && !playback.current) return;
      const urls: string[] = [];
      if (!playback.current)
        for (const item of state.items) {
          if (item.kind === "live" || item.episode) continue;
          for (const url of [item.image, item.banner]) {
            if (url && !sent.has(url) && /^https?:\/\//.test(url)) {
              urls.push(url);
              if (urls.length >= (base ? 500 : 2)) break;
            }
          }
          if (urls.length >= (base ? 500 : 2)) break;
        }
      try {
        if (base) {
          const identity = deviceIdentity();
          const response = await fetch(
            new URL("/api/devices/" + identity.id + "/artworkwarm", base),
            {
              method: "POST",
              headers: {
                Authorization: "Bearer " + identity.key,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ urls, paused: playback.current }),
              signal: AbortSignal.timeout(5000),
            },
          );
          if (!response.ok) return;
        } else if (!playback.current && urls.length) {
          // The TV has a small quota: only prefetch a bounded first screen locally.
          if (sent.size >= 36) return;
          await Promise.allSettled(
            urls.map((url) =>
              cachedImage(
                url,
                new AbortController().signal,
                Math.min(state.settings.cacheMB * 0.25, 16) * 1048576,
              ),
            ),
          );
        }
        urls.forEach((url) => sent.add(url));
      } catch {
        /* Keep direct image loading available when the PC is offline. */
      }
    };
    let running = false;
    const tick = () => {
      if (!running) {
        running = true;
        void run().finally(() => {
          running = false;
        });
      }
    };
    tick();
    const timer = setInterval(tick, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
}
