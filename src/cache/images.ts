import { db } from "../database/db";
let active = 0;
let lastPrune = 0,
  storedSincePrune = 0;
const waiting: (() => void)[] = [];
async function slot() {
  if (active >= 3) await new Promise<void>((resolve) => waiting.push(resolve));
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
export async function cachedImage(
  url: string,
  signal: AbortSignal,
  maxBytes: number,
) {
  const parsed = new URL(url);
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  )
    throw Error();
  const cached = await db.images.get(url);
  if (cached && cached.fetched && Date.now() - cached.fetched < 7 * 86400000) {
    await db.images.update(url, { touched: Date.now() });
    return cached.blob;
  }
  const release = await slot();
  const timeoutController = new AbortController();
  const abort = () => timeoutController.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 15000);
  try {
    signal.throwIfAborted();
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
    const blob = await response.blob();
    if (blob.size > 4 * 1024 * 1024) throw Error();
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
