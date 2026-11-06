import { db } from "../database/db";
const inflight = new Map<string, Promise<Blob>>();
let active = 0;
let lastPrune = 0,
  storedSincePrune = 0;
const waiting: (() => void)[] = [];
async function slot() {
  if (active >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  return () => {
    active--;
    waiting.shift()?.();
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
async function loadImage(url: string, _signal: AbortSignal, maxBytes: number) {
  const parsed = new URL(url);
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  )
    throw Error();
  const cached = await db.images.get(url);
  if (cached) {
    const blob = await compactImage(cached.blob);
    await db.images.update(url, {
      touched: Date.now(),
      ...(blob.size < cached.size ? { blob, size: blob.size } : {}),
    });
    return blob;
  }
  const release = await slot();
  const timeoutController = new AbortController();
  const abort = () => timeoutController.abort();

  const timeout = setTimeout(abort, 15000);
  try {
    const response = await fetch(url, {
      signal: timeoutController.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("image/")
    )
      throw Error();
    const original = await response.blob();
    if (original.size > 4 * 1024 * 1024) throw Error();
    const blob = await compactImage(original);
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

/** Foreground cards share this work; stop adding jobs as soon as selection changes. */
export async function prefetchImages(
  urls: string[],
  signal: AbortSignal,
  maxBytes = 8 * 1048576,
) {
  let next = 0;
  await Promise.all(
    [0, 1].map(async () => {
      while (!signal.aborted && next < urls.length) {
        const url = urls[next++];
        try {
          await cachedImage(url, signal, maxBytes);
        } catch {}
      }
    }),
  );
}

/** Shared work survives card unmounts and is saved for the next visit. */
export function cachedImage(
  url: string,
  signal: AbortSignal,
  maxBytes: number,
) {
  let request = inflight.get(url);
  if (!request) {
    request = loadImage(url, signal, maxBytes);
    inflight.set(url, request);
    void request.finally(() => inflight.delete(url)).catch(() => {});
  }
  return request;
}
