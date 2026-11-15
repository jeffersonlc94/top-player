import { mkdir, writeFile, access } from "node:fs/promises";
import nodePath from "node:path";
import { wireGuardProfile } from "../../manager/src/wireguard";
import { createServer } from "node:http";
import { request as httpsRequest } from "node:https";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { authenticated, destination } from "./security";
const token = process.env.GATEWAY_TOKEN || "",
  allowed = new Set(
    (process.env.ALLOWED_HOSTS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
const publicBase = new URL(process.env.PUBLIC_URL || "https://localhost");
if (token.length < 24 || !allowed.size || publicBase.protocol !== "https:")
  throw Error(
    "Configure GATEWAY_TOKEN (24+ caracteres), ALLOWED_HOSTS e PUBLIC_URL HTTPS",
  );
const requireVpn = process.env.REQUIRE_VPN === "true";
interface TicketGroup {
  expires: number;
  children: Map<string, string>;
}
const sessions = new Map<string, { url: string; group: TicketGroup }>();
async function vpn() {
  const iface = process.env.WG_INTERFACE;
  if (!iface || !/^[a-zA-Z0-9_-]{1,20}$/.test(iface)) return "unknown";
  try {
    const { stdout } = await promisify(execFile)(
      "wg",
      ["show", iface, "latest-handshakes"],
      { timeout: 3000 },
    );
    const times = stdout
      .trim()
      .split("\n")
      .map((l) => Number(l.split(/\s+/)[1]));
    return times.some((t) => t > 0 && Date.now() / 1000 - t < 180)
      ? "connected"
      : "disconnected";
  } catch {
    return "unknown";
  }
}
function ticket(url: string, group?: TicketGroup) {
  const existing = group?.children.get(url);
  if (existing) return existing;
  if (group && (group.expires <= Date.now() || group.children.size >= 2048))
    throw Error("Limite de segmentos da sessão");
  if (sessions.size >= 10000) throw Error("Limite de sessões");
  const id = randomBytes(24).toString("hex");
  const href = new URL("/stream/" + id, publicBase).href;
  sessions.set(id, { url, group: group || { expires: Date.now() + 4 * 3600000, children: new Map() } });
  group?.children.set(url, href);
  return href;
}
const cleanup = setInterval(() => {
  for (const [id, s] of sessions)
    if (s.group.expires <= Date.now()) sessions.delete(id);
}, 60000);
cleanup.unref();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Access-Control-Allow-Origin",
    process.env.APP_ORIGIN || "null",
  );
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization,Content-Type,Range",
  );
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  try {
    const path = new URL(req.url || "/", publicBase).pathname;
    const stream = path.startsWith("/stream/");
    if (!stream && !authenticated(req.headers.authorization, token)) {
      res.writeHead(401).end();
      return;
    }
    if (path === "/health" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          vpn: await vpn(),
          controlSupported: process.env.WIREGUARD_CONTROL === "true",
        }),
      );
      return;
    }
    if (path.startsWith("/vpn/") && req.method === "POST") {
      const directory = process.env.WG_PROFILE_DIR,
        iface = process.env.WG_INTERFACE;
      if (
        process.env.WIREGUARD_CONTROL !== "true" ||
        !directory ||
        !nodePath.isAbsolute(directory) ||
        !iface ||
        !/^[a-zA-Z0-9_-]{1,15}$/.test(iface)
      ) {
        res.writeHead(403).end("Controle WireGuard indisponivel");
        return;
      }
      const profile = nodePath.join(directory, iface + ".conf");
      if (path === "/vpn/profile") {
        if ((await vpn()) === "connected") {
          res.writeHead(409).end("Desative o perfil primeiro");
          return;
        }
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (Buffer.byteLength(body) > 70000) throw Error();
        }
        const config = JSON.parse(body).config;
        wireGuardProfile(config);
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFile(profile, config, { mode: 0o600 });
      } else if (path === "/vpn/connect" || path === "/vpn/disconnect") {
        await access(profile);
        await promisify(execFile)(
          "wg-quick",
          [path === "/vpn/connect" ? "up" : "down", profile],
          { timeout: 20000, maxBuffer: 65536 },
        );
      } else {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ vpn: await vpn() }));
      return;
    }
    if (path === "/session" && req.method === "POST") {
      if (requireVpn && (await vpn()) !== "connected") {
        res.writeHead(503).end("VPN indisponível");
        return;
      }
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) throw Error();
      }
      const target = String(JSON.parse(body).url);
      await destination(target, allowed);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ url: ticket(target) }));
      return;
    }
    if (!stream || req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    const session = sessions.get(path.slice(8));
    if (!session || session.group.expires <= Date.now()) {
      res.writeHead(401).end();
      return;
    }
    if (requireVpn && (await vpn()) !== "connected") {
      res.writeHead(503).end("VPN indisponível");
      return;
    }
    const { url, address } = await destination(session.url, allowed);
    const headers: Record<string, string> = {};
    if (req.headers.range && /^bytes=\d*-\d*$/.test(req.headers.range))
      headers.Range = req.headers.range;
    const upstream = httpsRequest(
      url,
      {
        headers,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        timeout: 20000,
      },
      async (response) => {
        try {
          const status = response.statusCode || 502;
          if (status >= 300 && status < 400) {
            response.destroy();
            res.writeHead(502).end("Redirecionamento não permitido");
            return;
          }
          const type = String(
            response.headers["content-type"] || "application/octet-stream",
          );
          if (/mpegurl/i.test(type) || /\.m3u8$/i.test(url.pathname)) {
            let text = "";
            for await (const chunk of response) {
              text += chunk;
              if (text.length > 2 * 1024 * 1024) throw Error();
            }
            const rewrite = async (raw: string) => {
              const absolute = new URL(raw, url).href;
              await destination(absolute, allowed);
              return ticket(absolute, session.group);
            };
            const lines = [];
            for (const line of text.split(/\r?\n/)) {
              if (line.startsWith("#")) {
                let out = "",
                  last = 0;
                for (const m of line.matchAll(/URI="([^"]+)"/g)) {
                  out +=
                    line.slice(last, m.index) +
                    'URI="' +
                    (await rewrite(m[1])) +
                    '"';
                  last = m.index! + m[0].length;
                }
                lines.push(out + line.slice(last));
              } else
                lines.push(line.trim() ? await rewrite(line.trim()) : line);
            }
            res.writeHead(status, {
              "Content-Type": "application/vnd.apple.mpegurl",
            });
            res.end(lines.join("\n"));
          } else if (/dash\+xml/i.test(type) || /\.mpd$/i.test(url.pathname)) {
            response.destroy();
            res.writeHead(415).end("DASH via gateway não implementado");
          } else {
            const forwarded: Record<string, string> = { "Content-Type": type };
            for (const key of [
              "content-range",
              "accept-ranges",
              "content-length",
            ])
              if (response.headers[key])
                forwarded[key] = String(response.headers[key]);
            res.writeHead(status, forwarded);
            response.pipe(res);
            response.on("error", () => res.destroy());
            res.on("close", () => response.destroy());
          }
        } catch {
          response.destroy();
          if (!res.headersSent) res.writeHead(502);
          res.end();
        }
      },
    );
    upstream.on("timeout", () => upstream.destroy());
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on("close", () => upstream.destroy());
    upstream.end();
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end("Solicitação inválida");
  }
}).listen(Number(process.env.PORT || 8787), "127.0.0.1", () =>
  console.log("Gateway iniciado na interface local. Use um terminador TLS."),
);
