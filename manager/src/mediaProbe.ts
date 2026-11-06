import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
} from "node:http";
import { request as httpsRequest } from "node:https";
import { lookup } from "node:dns/promises";
import { readdir, stat, unlink } from "node:fs/promises";
import { isIP } from "node:net";
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import path from "node:path";
import { PrivateStorage } from "./storage";
import { fileLanguage, type FileProbe } from "../../src/player/probeMatching";
import type { Source } from "../../src/models";
export function publicAddress(a: string) {
  if (a.includes(":"))
    return (
      /^[23][0-9a-f]{3}:/i.test(a) && !/^2001:db8/i.test(a) && !a.includes(".")
    );
  const p = a.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  return !(
    p[0] === 0 ||
    p[0] === 10 ||
    p[0] === 127 ||
    p[0] >= 224 ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && (p[1] === 168 || p[1] === 0)) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19 || p[1] === 51)) ||
    (p[0] === 203 && p[1] === 0 && p[2] === 113)
  );
}
export async function checkedUrl(raw: string) {
  const u = new URL(raw);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    raw.length > 8192
  )
    throw Error("Destino inválido");
  const addresses = isIP(u.hostname)
    ? [{ address: u.hostname, family: isIP(u.hostname) }]
    : await lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error("Destino privado bloqueado");
  return { url: u, address: addresses[0] };
}
export async function remote(
  raw: string,
  range: string | undefined,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const { url, address } = await checkedUrl(raw);
  if (signal.aborted) throw Error("Cancelado");
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        method: "GET",
        agent: false,
        headers: {
          "Accept-Encoding": "identity",
          ...(range ? { Range: range } : {}),
        },
        lookup: ((_h: any, o: any, done: any) =>
          o?.all
            ? done(null, [address])
            : done(null, address.address, address.family)) as any,
      },
      resolve,
    );
    const abort = () => request.destroy(Error("Cancelado"));
    signal.addEventListener("abort", abort, { once: true });
    request.on("error", reject);
    request.on("close", () => signal.removeEventListener("abort", abort));
    request.setTimeout(10000, () => request.destroy(Error("Tempo excedido")));
    request.end();
  });
}
export function normalizeProbe(raw: any): FileProbe {
  if (
    !Array.isArray(raw.streams) ||
    raw.streams.filter(
      (s: any) => s.codec_type === "audio" || s.codec_type === "subtitle",
    ).length > 48
  )
    throw Error("Inventário excedido");
  return {
    duration: Number(raw.format?.duration) * 1000,
    format: String(raw.format?.format_name || "").slice(0, 80),
    tracks: (Array.isArray(raw.streams) ? raw.streams : [])
      .filter(
        (s: any) => s.codec_type === "audio" || s.codec_type === "subtitle",
      )
      .map((s: any) => ({
        type: s.codec_type === "audio" ? "AUDIO" : "TEXT",
        codec:
          typeof s.codec_name === "string"
            ? s.codec_name.slice(0, 40)
            : undefined,
        channels: Number(s.channels) || undefined,
        sampleRate: Number(s.sample_rate) || undefined,
        id:
          typeof s.id === "string" && /^(?:0x[0-9a-f]+|\d+)$/i.test(s.id)
            ? s.id
            : undefined,
        language: fileLanguage(s.tags?.language, s.tags?.title),
      })),
  };
}
export async function runProbe(
  url: string,
  executable: string,
): Promise<FileProbe> {
  let bytes = 0,
    requests = 0;
  const controllers = new Set<AbortController>();
  const server = createServer(async (req, res) => {
    if (
      req.url !== "/media" ||
      ++requests > 16 ||
      (req.headers.range && !/^bytes=\d+-\d*$/.test(req.headers.range))
    ) {
      res.writeHead(403).end();
      return;
    }
    const c = new AbortController();
    controllers.add(c);
    res.on("close", () => c.abort());
    const timeout = setTimeout(() => c.abort(), 12000);
    try {
      let current = url,
        response: IncomingMessage | undefined;
      for (let hop = 0; hop < 4; hop++) {
        response = await remote(current, req.headers.range, c.signal);
        if (
          (response.statusCode || 0) < 300 ||
          (response.statusCode || 0) >= 400
        )
          break;
        const next = new URL(response.headers.location || "", current);
        if (new URL(url).protocol === "https:" && next.protocol !== "https:") {
          response.destroy();
          throw Error();
        }
        response.destroy();
        if (hop === 3) throw Error();
        current = next.href;
      }
      if (!response) throw Error();
      const headers: Record<string, string> = {};
      for (const h of [
        "content-type",
        "content-length",
        "content-range",
        "accept-ranges",
      ]) {
        const v = response.headers[h];
        if (typeof v === "string") headers[h] = v;
      }
      res.writeHead(response.statusCode || 502, headers);
      for await (const chunk of response) {
        bytes += chunk.length;
        if (bytes > 64 * 1048576) throw Error();
        if (!res.write(chunk))
          await new Promise<void>((resolve, reject) => {
            res.once("drain", resolve);
            res.once("close", () => reject(Error()));
          });
      }
      res.end();
    } catch {
      res.destroy();
    } finally {
      clearTimeout(timeout);
      c.abort();
      controllers.delete(c);
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const port = (server.address() as any).port;
    const args = [
      "-v",
      "error",
      "-rw_timeout",
      "10000000",
      "-probesize",
      "8388608",
      "-analyzeduration",
      "5000000",
      "-protocol_whitelist",
      "http,tcp",
      "-format_whitelist",
      "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mpegts,avi",
      "-show_entries",
      "format=format_name,duration:stream=index,id,codec_type,codec_name,channels,sample_rate:stream_tags=language,title",
      "-of",
      "json",
      `http://127.0.0.1:${port}/media`,
    ];
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(executable, args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
      let out = "",
        finished = false;
      const done = (error?: unknown) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        error ? reject(Error("Análise do arquivo indisponível")) : resolve(out);
      };
      const timer = setTimeout(() => {
        child.kill();
        done(true);
      }, 45000);
      child.stdout.on("data", (d) => {
        out += d;
        if (out.length > 1048576) {
          child.kill();
          done(true);
        }
      });
      child.on("error", () => done(true));
      child.on("exit", (code) => done(code !== 0));
    });
    const result = normalizeProbe(JSON.parse(output));
    if (!Number.isFinite(result.duration) || !result.tracks.length)
      throw Error();
    return result;
  } finally {
    for (const c of controllers) c.abort();
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
}
async function prune(storage: PrivateStorage) {
  const names = (await readdir(storage.directory)).filter((n) =>
    /^probe-[a-f0-9]{64}\.enc$/.test(n),
  );
  if (names.length <= 256) return;
  const rows = await Promise.all(
    names.map(async (n) => ({
      name: n,
      time: (await stat(path.join(storage.directory, n))).mtimeMs,
    })),
  );
  rows.sort((a, b) => a.time - b.time);
  await Promise.all(
    rows
      .slice(0, rows.length - 256)
      .map((r) => unlink(path.join(storage.directory, r.name)).catch(() => {})),
  );
}
export async function createMediaProbe(
  storage: PrivateStorage,
  options: {
    runner?: typeof runProbe;
    validate?: typeof checkedUrl;
    executable?: string;
  } = {},
) {
  let secret = await storage.read("probe-secret.enc");
  if (!secret) {
    secret = randomBytes(32);
    await storage.write("probe-secret.enc", secret);
  }
  let tail: Promise<unknown> = Promise.resolve();
  const pending = new Map<string, Promise<FileProbe>>();
  const run = options.runner || runProbe,
    validate = options.validate || checkedUrl;
  return async (
    device: string,
    source: Source,
    url: string,
    duration: number,
  ) => {
    if (!source.enabled || source.gateway)
      throw Error("Fonte não disponível para análise local");
    const original = new URL(url),
      configured = new URL(source.url);
    if (
      original.hostname !== configured.hostname ||
      (original.protocol === "http:" && !source.allowHttp)
    )
      throw Error("Destino fora da fonte configurada");
    await validate(url);
    const key = createHmac("sha256", secret!)
        .update(device + "\n" + source.id + "\n" + url)
        .digest("hex"),
      name = "probe-" + key + ".enc";
    const cached = await storage.read(name);
    if (cached) {
      try {
        const c = JSON.parse(cached.toString());
        if (
          c.expires > Date.now() &&
          (!c.result || Math.abs(c.result.duration - duration) <= 1500)
        ) {
          if (c.result) return c.result as FileProbe;
          throw Error("Análise indisponível em cache");
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "Análise indisponível em cache"
        )
          throw error;
      }
    }
    if (pending.has(key)) return pending.get(key)!;
    if (pending.size >= 4) throw Error("Fila de análise ocupada");
    const job = tail
      .catch(() => {})
      .then(async () => {
        try {
          const result = await run(
            url,
            options.executable ||
              process.env.FFPROBE_PATH ||
              path.join(storage.directory, "tools", "ffprobe.exe"),
          );
          await storage.write(
            name,
            Buffer.from(
              JSON.stringify({ expires: Date.now() + 3600000, result }),
            ),
          );
          void prune(storage).catch(() => {});
          return result;
        } catch {
          await storage.write(
            name,
            Buffer.from(JSON.stringify({ expires: Date.now() + 15 * 60000 })),
          );
          throw Error("Análise do arquivo indisponível");
        }
      });
    pending.set(key, job);
    tail = job;
    void job.finally(() => pending.delete(key)).catch(() => {});
    return job;
  };
}
