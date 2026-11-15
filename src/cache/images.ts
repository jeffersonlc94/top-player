import { db } from "../database/db";
type ImageJob = {
  controller: AbortController;
  consumers: number;
  foreground: boolean;
  request?: Promise<Blob>;
};
const inflight = new Map<string, ImageJob>();
const failedImages = new Set<string>();
export const imageFailed = (url?: string) => !!url && failedImages.has(url);
export function markImageFailed(url: string) {
  if (failedImages.size >= 256)
    failedImages.delete(failedImages.values().next().value!);
  failedImages.add(url);
}
export const markImageLoaded = (url: string) => failedImages.delete(url);
let revision = 0;
const listeners = new Set<() => void>();
export const imageCacheRevision = () => revision;
export function subscribeImageCache(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const invalidateImage = (url: string) => db.images.delete(url);
export async function resetImageCache() {
  await db.images.clear();
  failedImages.clear();
  revision++;
  for (const job of inflight.values()) job.controller.abort();
  inflight.clear();
  listeners.forEach((listener) => listener());
}
let active = 0;
let lastPrune = 0,
  storedSincePrune = 0;
const waiting: { job: ImageJob; resolve: () => void }[] = [];
async function slot(job: ImageJob) {
  if (active >= 2)
    await new Promise<void>((resolve) => waiting.push({ job, resolve }));
  else active++;
  return () => {
    if (waiting.length) {
      const foreground = waiting.findIndex(
        ({ job }) => job.foreground && !job.controller.signal.aborted,
      );
      const [next] = waiting.splice(Math.max(0, foreground), 1);
      next.resolve();
    } else active--;
  };
}
export async function pruneImages(maxBytes: number) {
  const rows: { url: string; size: number }[] = [];
  await db.images.orderBy("touched").each((row) => {
    rows.push({ url: row.url, size: row.size });
  });
  let size = rows.reduce((sum, row) => sum + row.size, 0);
  for (const row of rows) {
    if (size <= maxBytes) break;
    await db.images.delete(row.url);
    size -= row.size;
  }
}
const maxImageSize = 4 * 1024 * 1024;

async function readImage(response: Response) {
  if (Number(response.headers.get("content-length")) > maxImageSize)
    throw Error();
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  if (!type?.startsWith("image/")) throw Error();
  const reader = response.body?.getReader?.();
  if (!reader) {
    const blob = await response.blob();
    if (!blob.size || blob.size > maxImageSize) throw Error();
    return blob;
  }
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxImageSize) {
        void reader.cancel().catch(() => {});
        throw Error();
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw Error();
  return new Blob(chunks, { type });
}

async function loadImage(
  url: string,
  maxBytes: number,
  generation: number,
  job: ImageJob,
) {
  const parsed = new URL(url);
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  )
    throw Error();
  const cached = await db.images.get(url).catch(() => undefined);
  if (cached) {
    void db.images.update(url, { touched: Date.now() }).catch(() => {});
    return cached.blob;
  }
  const release = await slot(job);
  const timeoutController = new AbortController();
  const abort = () => timeoutController.abort();

  const timeout = setTimeout(abort, 15000);
  const signal = job.controller.signal;
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (signal.aborted) throw new DOMException("Capa cancelada", "AbortError");
    const response = await fetch(url, {
      signal: timeoutController.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error();
    const original = await readImage(response);
    if (signal.aborted) throw new DOMException("Capa cancelada", "AbortError");
    const blob = await compactImage(original);
    if (signal.aborted || generation !== revision) return blob;
    try {
      await db.images.put({
        url,
        blob,
        size: blob.size,
        touched: Date.now(),
        fetched: Date.now(),
      });
      storedSincePrune++;
      if (storedSincePrune >= 30 || Date.now() - lastPrune > 30000) {
        lastPrune = Date.now();
        storedSincePrune = 0;
        void pruneImages(maxBytes).catch(() => {});
      }
    } catch {
      void pruneImages(maxBytes * 0.5).catch(() => {});
    }
    return blob;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);

    release();
  }
}

let thumbnailWork: Promise<unknown> = Promise.resolve();
/** Smaller covers use the TV's own persistent storage. Decode one at a time. */
export function compactImage(blob: Blob): Promise<Blob> {
  const work = thumbnailWork
    .catch(() => {})
    .then(async () => {
      if (
        blob.size < 24000 ||
        typeof createImageBitmap !== "function" ||
        typeof document === "undefined"
      )
        return blob;
      let bitmap: ImageBitmap | undefined;
      try {
        bitmap = await createImageBitmap(blob);
        const scale = Math.min(1, 400 / bitmap.width, 600 / bitmap.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (!context) return blob;
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const compact = await new Promise<Blob | null>((r) =>
          canvas.toBlob(r, "image/jpeg", 0.76),
        );
        return compact && compact.size < blob.size ? compact : blob;
      } catch {
        return blob;
      } finally {
        bitmap?.close();
      }
    });
  thumbnailWork = work;
  return work;
}

export async function prefetchImages(
  urls: string[],
  signal: AbortSignal,
  maxBytes = 8 * 1048576,
) {
  for (const url of urls) {
    if (signal.aborted) return;
    try {
      await cachedImage(url, signal, maxBytes, false);
    } catch {}
  }
}

/** Keep one request per URL and promote shared prefetch work when its card becomes visible. */
export function cachedImage(
  url: string,
  signal: AbortSignal,
  maxBytes: number,
  foreground = true,
) {
  if (signal.aborted)
    return Promise.reject(new DOMException("Capa cancelada", "AbortError"));
  const existing = inflight.get(url);
  const job: ImageJob =
    existing && !existing.controller.signal.aborted
      ? existing
      : { controller: new AbortController(), consumers: 0, foreground };
  job.consumers++;
  job.foreground ||= foreground;
  const unsubscribe = () => signal.removeEventListener("abort", cancel);
  const cancel = () => {
    job.consumers--;
    unsubscribe();
    queueMicrotask(() => {
      if (!job.consumers) job.controller.abort();
    });
  };
  signal.addEventListener("abort", cancel, { once: true });
  if (!job.request) {
    job.request = loadImage(url, maxBytes, revision, job);
    inflight.set(url, job);
    void job.request
      .finally(() => {
        if (inflight.get(url) === job) inflight.delete(url);
      })
      .catch(() => {});
  }
  void job.request.finally(unsubscribe).catch(() => {});
  return job.request;
}
