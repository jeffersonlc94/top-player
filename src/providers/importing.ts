import type { Media, Source } from "../models";
export interface ImportOptions {
  signal?: AbortSignal;
  onBatch?: (items: Media[]) => void;
  onCategories?: (kind: Media["kind"], names: string[]) => void;
  onProgress?: (percent: number | undefined) => void;
}
export async function* responseLines(
  response: Response,
  signal?: AbortSignal,
  onProgress?: (percent: number | undefined) => void,
): AsyncGenerator<string> {
  if (!response.body) {
    for (const line of (await response.text()).split(/\r?\n/)) {
      signal?.throwIfAborted();
      yield line;
    }
    onProgress?.(100);
    return;
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let pending = "";
  let received = 0;
  let lastPercent: number | undefined = -1;
  const encoding = response.headers.get("content-encoding");
  const total = !encoding || encoding === "identity"
    ? Number(response.headers.get("content-length")) : 0;
  const abort = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      received += value?.byteLength || 0;
      const percent = done ? 100 : total > 0 ? Math.min(99, Math.floor(received / total * 100)) : undefined;
      if (percent !== lastPercent) { onProgress?.(percent); lastPercent = percent; }
      pending += decoder.decode(value, { stream: !done });
      let index;
      while ((index = pending.indexOf("\n")) >= 0) {
        yield pending.slice(0, index).replace(/\r$/, "");
        pending = pending.slice(index + 1);
      }
      if (pending.length > 2 * 1048576) throw Error("Linha M3U grande demais");
      if (done) break;
    }
    if (pending) yield pending.replace(/\r$/, "");
  } finally {
    signal?.removeEventListener("abort", abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export function discoveredEpg(source: Source, header: string) {
  if (source.epg) return;
  const match = header.match(/(?:x-tvg-url|url-tvg)\s*=\s*["']([^"']+)["']/i);
  if (!match) return;
  for (const value of match[1].split(",")) {
    try {
      const url = new URL(value.trim(), source.url);
      if (url.username || url.password) continue;
      if (
        url.protocol === "https:" ||
        (url.protocol === "http:" && source.allowHttp)
      ) {
        source.epg = url.href;
        return;
      }
    } catch {}
  }
}
