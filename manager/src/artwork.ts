import { createHmac, randomBytes } from "node:crypto";
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { PrivateStorage } from "./storage";
import { remote } from "./mediaProbe";

/** Private, bounded disk cache. URLs never appear in filenames or logs. */
export async function createArtworkCache(storage: PrivateStorage) {
  let secret = await storage.read("artwork-secret.enc");
  if (!secret) {
    secret = randomBytes(32);
    await storage.write("artwork-secret.enc", secret);
  }
  const key = (url: string) =>
    "artwork-" +
    createHmac("sha256", secret!).update(url).digest("hex") +
    ".enc";
  const inflight = new Map<string, Promise<Buffer>>();
  const queue = new Set<string>();
  const failed = new Map<string, number>();
  let active = 0,
    pausedUntil = 0,
    downloaded = 0,
    lastPrune = 0;
  const maximum = 2 * 1024 ** 3;
  async function prune() {
    const files = await readdir(storage.directory);
    const rows = [];
    for (const name of files.filter((n) =>
      /^artwork-[a-f0-9]{64}\.enc$/.test(n),
    )) {
      const info = await stat(path.join(storage.directory, name));
      rows.push({ name, size: info.size, time: info.mtimeMs });
    }
    let size = rows.reduce((s, r) => s + r.size, 0);
    for (const row of rows.sort((a, b) => a.time - b.time)) {
      if (size <= maximum) break;
      await unlink(path.join(storage.directory, row.name));
      size -= row.size;
    }
  }
  async function download(url: string) {
    const existing = await storage.read(key(url));
    if (existing) return existing;
    let target = url;
    const signal = AbortSignal.timeout(20000);
    for (let redirects = 0; redirects <= 4; redirects++) {
      const response = await remote(target, undefined, signal);
      if ([301, 302, 303, 307, 308].includes(response.statusCode || 0)) {
        const next = new URL(response.headers.location || "", target);
        response.destroy();
        if (new URL(target).protocol === "https:" && next.protocol !== "https:")
          throw Error("Redirecionamento inválido");
        target = next.href;
        continue;
      }
      const type = String(response.headers["content-type"] || "").split(";")[0];
      if (
        response.statusCode !== 200 ||
        !/^image\/(jpeg|png|webp|gif|avif)$/.test(type)
      ) {
        response.destroy();
        throw Error("Imagem indisponível");
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response) {
        size += chunk.length;
        if (size > 4 * 1024 ** 2) {
          response.destroy();
          throw Error("Imagem excedida");
        }
        chunks.push(chunk);
      }
      const bytes = Buffer.concat([Buffer.from(type + "\n"), ...chunks]);
      await storage.write(key(url), bytes);
      downloaded++;
      if (Date.now() - lastPrune > 60000) {
        lastPrune = Date.now();
        void prune().catch(() => {});
      }
      return bytes;
    }
    throw Error("Redirecionamentos excedidos");
  }
  function get(url: string) {
    const parsed = new URL(url);
    if (
      !/^https?:$/.test(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      url.length > 8192
    )
      throw Error("URL inválida");
    let task = inflight.get(url);
    if (!task) {
      if (inflight.size >= 12) throw Error("Fila ocupada");
      task = download(url);
      inflight.set(url, task);
      void task.finally(() => inflight.delete(url)).catch(() => {});
    }
    return task;
  }
  async function pump() {
    while (active < 2 && queue.size && Date.now() > pausedUntil) {
      const url = queue.values().next().value!;
      queue.delete(url);
      if (Date.now() - (failed.get(url) || 0) < 3600000) continue;
      active++;
      void get(url)
        .catch(() => {
          failed.set(url, Date.now());
          if (failed.size > 2000) failed.delete(failed.keys().next().value!);
        })
        .finally(() => {
          active--;
          void pump();
        });
    }
  }
  const timer = setInterval(() => void pump(), 5000);
  timer.unref();
  return {
    get,
    warm(urls: unknown[], paused: boolean) {
      if (paused) pausedUntil = Date.now() + 20000;
      for (const url of urls)
        if (
          typeof url === "string" &&
          /^https?:\/\//.test(url) &&
          url.length < 8192 &&
          queue.size < 30000
        )
          queue.add(url);
      void pump();
      return { queued: queue.size, active, downloaded, limitMB: 2048 };
    },
    close() {
      clearInterval(timer);
      queue.clear();
    },
  };
}
