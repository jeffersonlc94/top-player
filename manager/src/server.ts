import { createMediaProbe } from "./mediaProbe";
import { matchFileTracks } from "../../src/player/probeMatching";
import { PairingBroker } from "./pairing";
import {
  createServer as httpServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createServer as httpsServer } from "node:https";
import { readFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrivateStorage, keyHash, validDeviceKey } from "./storage";
import { wireGuardProfile } from "./wireguard";
import {
  sourceConfiguration,
  settingsConfiguration,
} from "../../src/security/configuration";
import type { Source, Settings } from "../../src/models";
interface Device {
  hash: string;
  enrollmentHash?: string;
  version: number;
  config: { sources: Source[]; settings: Partial<Settings> };
  info: { ip?: string; mac?: string };
  lastSeen: number;
  status: Record<string, unknown>;
  files: Record<string, { name: string }>;
  vpn?: { name: string; config: string; activeRequested?: boolean };
}
export async function createManager(
  options: {
    directory?: string;
    host?: string;
    publicBase?: string;
    gatewayOrigin?: string;
    enrollmentCode?: string;
    uploadLimitBytes?: number;
    tls?: { cert: string; key: string };
  } = {},
) {
  const storage = new PrivateStorage(
    options.directory || path.join(os.homedir(), ".top-player-manager"),
  );
  await storage.init();
  const uploadLimitBytes = options.uploadLimitBytes ?? 256 * 1048576;
  let uploadedBytes = await storage.playlistBytes();
  const probeMedia = await createMediaProbe(storage);
  const saved = await storage.read("devices.enc");
  const devices: Record<string, Device> = saved
    ? JSON.parse(saved.toString())
    : {};
  const pairing = new PairingBroker();
  const codeAttempts = new Map<string, { count: number; until: number }>();
  const pairingUntil = Date.now() + 600000;
  const enrollmentHash = options.enrollmentCode && /^[a-f0-9]{32}$/i.test(options.enrollmentCode)
    ? keyHash(options.enrollmentCode)
    : undefined;
  let saveQueue = Promise.resolve();
  const save = () => {
    const bytes = Buffer.from(JSON.stringify(devices));
    saveQueue = saveQueue.catch(() => {}).then(() => storage.write("devices.enc", bytes));
    return saveQueue;
  };
  const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
  const isLocal = (ip: string) =>
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) ||
    ip === "::1" ||
    /^f[cd]|^fe80:/i.test(ip);
  const hostAddress = (req: IncomingMessage) =>
    (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  const json = (res: ServerResponse, code: number, data: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(data));
  };
  const body = async (req: IncomingMessage, max = 1048576) => {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const value of req) {
      const chunk = Buffer.from(value);
      size += chunk.length;
      if (size > max) throw Error("Requisição grande demais");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  };
  const configuration = (value: any) => {
    if (!value || !Array.isArray(value.sources) || value.sources.length > 30)
      throw Error("Configuração inválida");
    const sources = value.sources.map(sourceConfiguration);
    if (new Set(sources.map((s: Source) => s.id)).size !== sources.length)
      throw Error("Fontes duplicadas");
    return { sources, settings: settingsConfiguration(value.settings || {}) };
  };
  const info = (d: Device) => ({
    version: d.version,
    configuration: d.config,
    device: d.info,
    lastSeen: d.lastSeen,
    online: Date.now() - d.lastSeen < 30000,
    status: d.status,
    vpn: d.vpn
      ? {
          ...wireGuardProfile(d.vpn.config, d.vpn.name),
          activeRequested: !!d.vpn.activeRequested,
        }
      : null,
  });
  let server: ReturnType<typeof httpServer>;
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Access-Control-Allow-Origin", "null");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization,Content-Type,X-Pairing-Claim",
    );
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,DELETE,OPTIONS",
    );
    const ip = hostAddress(req);
    if (!isLocal(ip)) {
      json(res, 403, { error: "Acesso permitido somente na rede local" });
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    try {
      const url = new URL(req.url || "/", "http://manager.local");
      const pathname = url.pathname;
      if (
        req.method === "GET" &&
        ["/", "/panel.js", "/panel.css"].includes(pathname)
      ) {
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        );
        const file = pathname === "/" ? "index.html" : pathname.slice(1);
        res.writeHead(200, {
          "Content-Type": file.endsWith(".js")
            ? "text/javascript; charset=utf-8"
            : file.endsWith(".css")
              ? "text/css; charset=utf-8"
              : "text/html; charset=utf-8",
        });
        res.end(await readFile(path.join(publicDir, file)));
        return;
      }
      if (pathname === "/api/register" && req.method === "POST") {
        const data = await body(req);
        if (
          !/^[a-zA-Z0-9-]{16,64}$/.test(data.id) ||
          !/^[0-9a-f]{32}$/i.test(data.key)
        )
          throw Error("Identidade inválida");
        let device = devices[data.id];
        if (device) {
          if (!validDeviceKey("Bearer " + data.key, device.hash)) {
            json(res, 401, { error: "Chave inválida" });
            return;
          }
        } else {
          if (Date.now() > pairingUntil || Object.keys(devices).length >= 20 ||
              Object.values(devices).some((registered) => registered.enrollmentHash === enrollmentHash) ||
              !validDeviceKey(
                typeof data.enrollmentCode === "string" ? "Bearer " + data.enrollmentCode : undefined,
                enrollmentHash || "",
              )) {
            json(res, 403, {
              error:
                "Cadastre a TV com um código de inscrição válido emitido pelo operador.",
            });
            return;
          }
          const config = configuration(data.configuration);
          device = devices[data.id] = {
            hash: keyHash(data.key),
            enrollmentHash,
            version: 1,
            config,
            info: {},
            lastSeen: Date.now(),
            status: {},
            files: {},
          };
          await save();
        }
        device.lastSeen = Date.now();
        device.info = {
          ip,
          mac:
            typeof data.info?.mac === "string"
              ? data.info.mac.slice(0, 40)
              : undefined,
        };
        json(res, 200, { version: device.version });
        return;
      }
      const fileMatch = pathname.match(/^\/api\/files\/([a-f0-9]{64})$/);
      if (fileMatch && req.method === "GET") {
        const token = fileMatch[1];
        const device = Object.values(devices).find((d) => d.files[token]);
        if (!device || (ip !== device.info.ip && !ip.startsWith("127."))) {
          json(res, 404, { error: "Arquivo indisponível" });
          return;
        }
        const content = await storage.read("file-" + token + ".enc");
        if (!content) {
          json(res, 404, { error: "Arquivo indisponível" });
          return;
        }
        res.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        });
        res.end(content);
        return;
      }
      if (pathname === "/api/pair-code" && req.method === "POST") {
        for (const [key, value] of codeAttempts)
          if (value.until <= Date.now()) codeAttempts.delete(key);
        const attempt = codeAttempts.get(ip) || {
          count: 0,
          until: Date.now() + 120000,
        };
        if (attempt.count >= 5) {
          json(res, 429, {
            error: "Aguarde dois minutos antes de tentar novamente",
          });
          return;
        }
        attempt.count++;
        codeAttempts.set(ip, attempt);
        try {
          const data = await body(req, 4096);
          json(
            res,
            200,
            pairing.claimCode(String(data.device), String(data.code)),
          );
        } catch {
          json(res, 401, {
            error: "Device Key inválida, expirada ou já utilizada",
          });
        }
        return;
      }
      const pairRoute = pathname.match(/^\/api\/pair\/([a-f0-9]{64})$/);
      if (pairRoute) {
        try {
          const data =
            req.method === "POST"
              ? pairing.claim(pairRoute[1])
              : pairing.status(
                  pairRoute[1],
                  String(req.headers["x-pairing-claim"] || ""),
                );
          const d = devices[data.device];
          json(res, 200, { ...data, info: d?.info });
        } catch {
          json(res, 401, {
            error: "Pareamento expirado, não autorizado ou já utilizado",
          });
        }
        return;
      }
      const match = pathname.match(
        /^\/api\/devices\/([a-zA-Z0-9-]{16,64})(?:\/(\w+))?$/,
      );
      if (!match) {
        json(res, 404, { error: "Não encontrado" });
        return;
      }
      const [, id, action] = match;
      const device = devices[id];
      if (
        !device ||
        !(
          validDeviceKey(req.headers.authorization, device.hash) ||
          pairing.authorized(id, req.headers.authorization)
        )
      ) {
        json(res, 401, { error: "Dispositivo ou Device Key inválidos" });
        return;
      }
      if (action === "probe" && req.method === "POST") {
        if (!validDeviceKey(req.headers.authorization, device.hash)) {
          json(res, 403, { error: "Consulta permitida somente pela TV" });
          return;
        }
        const data = await body(req, 16384),
          source = device.config.sources.find((s) => s.id === data.sourceId);
        if (
          !source ||
          typeof data.url !== "string" ||
          data.url.length > 8192 ||
          !Array.isArray(data.tracks) ||
          data.tracks.length > 48 ||
          !Number.isFinite(data.duration) ||
          data.duration <= 0
        ) {
          json(res, 400, { error: "Consulta inválida" });
          return;
        }
        const tracks = data.tracks
          .filter(
            (t: any) =>
              ["AUDIO", "TEXT"].includes(t.type) &&
              Number.isInteger(t.index) &&
              t.index >= 0,
          )
          .map((t: any) => ({
            type: t.type,
            index: t.index,
            language:
              typeof t.language === "string" ? t.language.slice(0, 16) : "",
            label: "",
            codec:
              typeof t.codec === "string" ? t.codec.slice(0, 40) : undefined,
            channels: Number(t.channels) || undefined,
            sampleRate: Number(t.sampleRate) || undefined,
            pid: typeof t.pid === "string" ? t.pid.slice(0, 30) : undefined,
          }));
        try {
          const file = await probeMedia(id, source, data.url, data.duration);
          json(res, 200, {
            bindings: matchFileTracks(tracks, file, data.duration),
            origin: "file",
          });
        } catch {
          json(res, 503, {
            error:
              "Metadados complementares indisponíveis; faixas originais preservadas",
          });
        }
        return;
      }
      if (action === "pairing") {
        if (!validDeviceKey(req.headers.authorization, device.hash)) {
          json(res, 403, { error: "Confirme o pareamento na TV" });
          return;
        }
        if (req.method === "POST") {
          json(res, 200, pairing.create(id));
          return;
        }
        if (req.method === "GET") {
          json(res, 200, { requests: pairing.list(id) });
          return;
        }
        if (req.method === "PUT") {
          const data = await body(req, 4096);
          pairing.decide(id, String(data.token), data.approve === true);
          json(res, 200, { ok: true });
          return;
        }
      }
      if (!action && req.method === "GET") {
        json(res, 200, info(device));
        return;
      }
      if (action === "changes" && req.method === "GET") {
        device.lastSeen = Date.now();
        const since = Number(url.searchParams.get("since") || 0);
        json(res, 200, {
          version: device.version,
          ...(since < device.version ? { configuration: device.config } : {}),
          vpn: device.vpn
            ? wireGuardProfile(device.vpn.config, device.vpn.name)
            : null,
        });
        return;
      }
      if (action === "status" && req.method === "POST") {
        const data = await body(req, 16384);
        device.lastSeen = Date.now();
        device.status = {
          items: Number(data.items) || 0,
          programmes: Number(data.programmes) || 0,
          busy: !!data.busy,
          version:
            typeof data.version === "string" ? data.version.slice(0, 20) : "",
          message:
            typeof data.message === "string"
              ? data.message
                  .replace(/https?:\/\/\S+/g, "[URL omitida]")
                  .slice(0, 200)
              : "",
        };
        json(res, 200, { ok: true });
        return;
      }
      if (action === "configuration" && req.method === "PUT") {
        const data = await body(req);
        if (data.version !== device.version) {
          json(res, 409, {
            error: "Configuração mudou. Recarregue antes de salvar.",
          });
          return;
        }
        device.config = configuration(data.configuration);
        device.version++;
        await save();
        json(res, 200, info(device));
        return;
      }
      if (action === "upload" && req.method === "POST") {
        const data = await body(req, 80 * 1048576);
        if (
          typeof data.content !== "string" ||
          Buffer.byteLength(data.content) > 64 * 1048576 ||
          !data.content.trim().startsWith("#EXTM3U") ||
          /#EXT-X-(TARGETDURATION|STREAM-INF)/.test(data.content)
        ) {
          json(res, 400, {
            error: "Envie uma playlist M3U de catálogo de até 64 MB",
          });
          return;
        }
        const token = randomBytes(32).toString("hex");
        const address = server.address();
        const port = typeof address === "object" ? address?.port : 8790;
        const lan =
          options.host && options.host !== "0.0.0.0"
            ? options.host
            : Object.values(os.networkInterfaces())
                .flat()
                .find((n) => n?.family === "IPv4" && !n.internal)?.address ||
              "127.0.0.1";
        const base =
          options.publicBase ||
          `${options.tls ? "https" : "http"}://${lan}:${port}`;
        const source = sourceConfiguration({
            id: randomUUID(),
            name: String(data.name || "Arquivo M3U"),
            type: "m3u",
            url: new URL("/api/files/" + token, base).href,
            kind: "live",
            enabled: true,
            allowHttp: !options.tls,
            interval: 0,
          });
        // AES-GCM adds a 12-byte IV and a 16-byte tag.
        const storedBytes = Buffer.byteLength(data.content) + 28;
        if (uploadedBytes + storedBytes > uploadLimitBytes) {
          json(res, 413, { error: "O gerenciador atingiu a cota de armazenamento de playlists." });
          return;
        }
        uploadedBytes += storedBytes;
        await storage.write("file-" + token + ".enc", Buffer.from(data.content));
        device.files[token] = { name: source.name };
        device.config.sources.push(source);
        device.version++;
        await save();
        json(res, 200, info(device));
        return;
      }
      if (action === "vpn" && req.method === "POST") {
        const data = await body(req, 70000);
        const summary = wireGuardProfile(
          data.config,
          String(data.name || "WireGuard"),
        );
        if (device.vpn?.activeRequested) {
          json(res, 409, {
            error: "Desative o perfil atual antes de substituí-lo",
          });
          return;
        }
        device.vpn = { name: summary.name, config: data.config };
        await save();
        json(res, 200, summary);
        return;
      }
      if (action === "vpn" && req.method === "DELETE") {
        if (device.vpn?.activeRequested) {
          json(res, 409, { error: "Desative a VPN antes de remover o perfil" });
          return;
        }
        delete device.vpn;
        await save();
        json(res, 200, { ok: true });
        return;
      }
      if (
        (action === "connect" || action === "disconnect") &&
        req.method === "POST"
      ) {
        const settings = device.config.settings;
        const base = new URL(settings.gatewayUrl || "");
        if (
          base.protocol !== "https:" ||
          base.origin !== options.gatewayOrigin ||
          !settings.gatewayToken ||
          base.username ||
          base.password
        ) {
          json(res, 400, {
            error: "Configure um gateway HTTPS autorizado e seu token",
          });
          return;
        }
        if (action === "connect" && !device.vpn)
          throw Error("Envie um perfil primeiro");
        const call = async (route: string, data: unknown) => {
          const response = await fetch(new URL(route, base), {
            method: "POST",
            redirect: "error",
            headers: {
              Authorization: "Bearer " + settings.gatewayToken,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(data),
            signal: AbortSignal.timeout(20000),
          });
          if (!response.ok)
            throw Error(
              "O gateway recusou a ação ou não habilitou controle WireGuard",
            );
          return response.json();
        };
        if (action === "connect") {
          await call("/vpn/profile", { config: device.vpn!.config });
          await call("/vpn/connect", {});
          device.vpn!.activeRequested = true;
        } else {
          await call("/vpn/disconnect", {});
          if (device.vpn) device.vpn.activeRequested = false;
        }
        await save();
        const health = await fetch(new URL("/health", base), {
          redirect: "error",
          headers: { Authorization: "Bearer " + settings.gatewayToken },
          signal: AbortSignal.timeout(10000),
        });
        json(res, 200, {
          result: health.ok ? await health.json() : { vpn: "unknown" },
        });
        return;
      }
      json(res, 404, { error: "Não encontrado" });
    } catch {
      json(res, 400, {
        error:
          "Não foi possível concluir. Confira os campos, o gateway e a conectividade.",
      });
    }
  };
  server = options.tls
    ? httpsServer(
        {
          cert: await readFile(options.tls.cert),
          key: await readFile(options.tls.key),
        },
        handler,
      )
    : httpServer(handler);
  return server;
}
if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const port = Number(process.env.MANAGER_PORT || 8790),
    host = process.env.MANAGER_HOST || "0.0.0.0";
  createManager({
    host,
    directory: process.env.MANAGER_STATE_DIR,
    publicBase: process.env.MANAGER_PUBLIC_URL,
    gatewayOrigin: process.env.MANAGER_GATEWAY_ORIGIN,
    enrollmentCode: process.env.MANAGER_ENROLLMENT_CODE,
    tls:
      process.env.MANAGER_TLS_CERT && process.env.MANAGER_TLS_KEY
        ? {
            cert: process.env.MANAGER_TLS_CERT,
            key: process.env.MANAGER_TLS_KEY,
          }
        : undefined,
  })
    .then((server) =>
      server.listen(port, host, () =>
        console.log(
          `Painel TOP PLAYER iniciado na porta ${port}.`,
        ),
      ),
    )
    .catch(() => {
      console.error(
        "Não foi possível iniciar o painel. Verifique a pasta privada e a porta.",
      );
      process.exitCode = 1;
    });
}
