import { create } from "zustand";
import { useEffect } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { deviceIdentity, normalizeDeviceKey } from "../services/device";
import { sourceConfiguration } from "../security/configuration";
import { importVpnProfile, localVpnProfile } from "../vpn/localProfile";
import { TvPairing } from "./pairing";
import { normalizeMac } from "./mac";
import { maskUrlPassword, restoreUrlPassword } from "./secrets";
import { tvPanelPage, tvPanelScript } from "./page";

export const pairing = new TvPairing();
export const useTvNetwork = create<{
  status: string;
  origin: string;
  invitation: { token: string; expires: number } | null;
  requests: { token: string; code: string }[];
}>(() => ({ status: "Desligado", origin: "", invitation: null, requests: [] }));
function publishRequests() {
  useTvNetwork.setState({
    requests: [...pairing.sessions]
      .filter(([, s]) => s.status === "pending" && s.expires > Date.now())
      .map(([token, s]) => ({ token, code: s.code })),
  });
}
export function newTvInvitation() {
  useTvNetwork.setState({ invitation: pairing.create() });
}
export function decideTvAccess(token: string, approve: boolean) {
  try {
    pairing.approve(token, approve);
  } catch {}
  publishRequests();
}
export function useTvNetworkServer(enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      pairing.clear();
      useTvNetwork.setState({
        status: "Desligado",
        origin: "",
        invitation: null,
        requests: [],
      });
      return;
    }
    let worker: Worker;
    useTvNetwork.setState({ status: "Iniciando acesso na TV…", origin: "" });
    try {
      worker = new Worker(new URL("./http.worker.ts", import.meta.url));
    } catch {
      useTvNetwork.setState({
        status: "Acesso de rede indisponível neste ambiente.",
      });
      return;
    }
    let stopped = false;
    let failedKeys = 0;
    let retryAt = 0;
    const timeout = setTimeout(() => {
      if (!useTvNetwork.getState().origin) {
        useTvNetwork.setState({
          status: "A TV não confirmou a abertura do acesso de rede.",
        });
        worker.terminate();
      }
    }, 8000);
    worker.onerror = () => {
      useTvNetwork.setState({
        status: "Acesso de rede indisponível nesta TV.",
        origin: "",
      });
    };
    worker.onmessage = async (event) => {
      const r = event.data;
      if (r.type === "ready") {
        clearTimeout(timeout);
        useTvNetwork.setState({
          status: "Ligado • aguardando celular",
          origin: r.origin,
        });
        newTvInvitation();
        return;
      }
      if (r.type === "error") {
        clearTimeout(timeout);
        useTvNetwork.setState({ status: r.message, origin: "" });
        return;
      }
      if (r.type !== "request" || stopped) return;
      const identity = deviceIdentity();
      let status = 200,
        body: unknown = {},
        contentType = "application/json; charset=utf-8";
      try {
        const token = String(r.headers.authorization || "").replace(
          /^Bearer /,
          "",
        );
        if (r.method === "GET" && r.path === "/") {
          body = tvPanelPage;
          contentType = "text/html; charset=utf-8";
        } else if (r.method === "GET" && r.path === "/panel.js") {
          body = tvPanelScript;
          contentType = "text/javascript; charset=utf-8";
        } else if (r.method === "GET" && r.path === "/api/health") {
          body = { app: "TOP PLAYER", version: __APP_VERSION__, server: "tv" };
        } else if (r.path === "/api/pair" && r.method === "POST") {
          const { mac, deviceKey, invitation } = JSON.parse(r.body);
          const tvMac = normalizeMac(identity.mac);
          const invited = typeof invitation === "string" && invitation.length > 0 &&
            invitation === pairing.invitation && Date.now() < pairing.expires;
          if (retryAt && Date.now() >= retryAt) {
            failedKeys = 0;
            retryAt = 0;
          }
          if (retryAt && !invited) {
            status = 429;
            body = { error: "Muitas tentativas. Abra o QR Code em Configurações → Dispositivo na TV para conectar agora." };
          } else if (!tvMac) {
            status = 503;
            body = { error: "A TV não disponibilizou o endereço MAC. Confira a conexão de rede da TV." };
          } else if (normalizeMac(mac) !== tvMac || normalizeDeviceKey(deviceKey) !== identity.pin) {
            if (invited) {
              pairing.invitation = "";
              useTvNetwork.setState({ invitation: null });
            } else if (++failedKeys >= 5) retryAt = Date.now() + 60000;
            status = 403;
            body = { error: "Endereço MAC ou Device Key incorretos." };
          } else {
            const access = pairing.claim(invitation, !invited);
            pairing.approve(access.session, true);
            if (invited) useTvNetwork.setState({ invitation: null });
            failedKeys = 0;
            retryAt = 0;
            body = { session: access.session };
          }
        } else if (r.path === "/api/pair" && r.method === "GET") {
          const s = pairing.get(token);
          body = { status: s.status, code: s.code };
          publishRequests();
        } else if (!pairing.authorized(token)) {
          status = 403;
          body = { error: "Conecte-se com a Device Key da TV." };
        } else if (r.path === "/api/tmdb" && r.method === "GET") {
          const { tmdbToken, tmdbEnabled } = useStore.getState().settings;
          body = { configured: Boolean(tmdbToken), enabled: tmdbEnabled };
        } else if (r.path === "/api/tmdb" && r.method === "POST") {
          const { token: value, enabled } = JSON.parse(r.body);
          if (typeof value !== "string" || value.length > 4096 || typeof enabled !== "boolean")
            throw Error();
          const tmdbToken = value.trim().replace(/^Bearer\s+/i, "");
          await useStore.getState().configure({
            tmdbEnabled: enabled,
            ...(tmdbToken ? { tmdbToken } : {}),
          });
          body = { saved: true };
        } else if (r.path === "/api/vpn" && r.method === "GET") {
          const profile = await localVpnProfile();
          body = { name: profile?.name || useStore.getState().vpnProfile?.name || "" };
        } else if (r.path === "/api/vpn" && r.method === "POST") {
          const { config, name } = JSON.parse(r.body);
          try {
            await importVpnProfile(config, typeof name === "string" ? name : "WireGuard");
            body = { saved: true };
          } catch {
            status = 400;
            body = { error: "Não foi possível importar o perfil. Confira o arquivo WireGuard .conf." };
          }
        } else if (r.path === "/api/sources" && r.method === "GET") {
          const sources = await db.sources.toArray();
          body = {
            sources: sources.map((s) => ({ id: s.id, name: s.name, type: s.type })),
          };
        } else if (r.path === "/api/sources" && r.method === "POST") {
          if (useStore.getState().busy || useStore.getState().catalogLoading)
            throw Error("Aguarde a atualização atual da TV terminar.");
          const value = JSON.parse(r.body),
            u = new URL(value.url);
          const source = sourceConfiguration({
            ...value,
            id: crypto.randomUUID(),
            allowHttp: true,
            enabled: true,
            interval: 24,
            username: value.username || u.searchParams.get("username") || "",
            password: value.password || u.searchParams.get("password") || "",
            gateway: false,
          });
          await db.sources.put(source);
          useStore.setState({
            sources: [...useStore.getState().sources, source],
          });
          void useStore.getState().refresh(source);
          body = { saved: true };
        } else if (r.path === "/api/sources/details" && r.method === "POST") {
          const { id } = JSON.parse(r.body);
          if (typeof id !== "string") throw Error();
          const source = await db.sources.get(id);
          if (!source) {
            status = 404;
            body = { error: "Lista não encontrada na TV." };
          } else {
            // A senha nunca sai da TV: o painel só fica sabendo que existe uma.
            const { name, url, username, password, epg } = source;
            body = { name, url: maskUrlPassword(url), username, hasPassword: !!password, epg };
          }
        } else if (r.path === "/api/sources/edit" && r.method === "POST") {
          const { id, name, url, username, password, epg, clearEpg } = JSON.parse(r.body);
          const store = useStore.getState();
          if (store.busy || store.catalogLoading) {
            status = 409;
            body = { error: "Aguarde a atualização atual da TV terminar." };
          } else {
            const previous = await db.sources.get(id);
            if (!previous) throw Error();
            const nextUrl = url ? restoreUrlPassword(url, previous.url) : previous.url;
            const parsed = new URL(nextUrl);
            const validated = sourceConfiguration({
              ...previous, name, url: nextUrl, allowHttp: previous.allowHttp || parsed.protocol === "http:",
              username: username ?? ((url && parsed.searchParams.get("username")) || previous.username),
              password: password ?? ((url && parsed.searchParams.get("password")) || previous.password),
              epg: clearEpg === "on" ? "" : epg || previous.epg,
            });
            const { categories, catalogRevision, importReport, classificationVersion } = previous;
            const sameAccount = validated.url === previous.url &&
              validated.username === previous.username && validated.password === previous.password;
            const updated = { ...validated, categories, catalogRevision, importReport, classificationVersion,
              expiresAt: sameAccount ? previous.expiresAt : undefined,
              expirationCheckedAt: sameAccount ? previous.expirationCheckedAt : undefined };
            await db.sources.put(updated);
            useStore.setState((state) => ({ sources: state.sources.map((source) => source.id === id ? updated : source) }));
            if (updated.enabled && (updated.url !== previous.url || updated.username !== previous.username ||
                updated.password !== previous.password || updated.epg !== previous.epg))
              void useStore.getState().refresh(updated);
            body = { saved: true };
          }
        } else {
          status = 404;
          body = { error: "Página não encontrada." };
        }
      } catch {
        status = 400;
        body = {
          error:
            "Pedido expirado, dados inválidos ou TV ocupada. Confira a televisão.",
        };
      }
      if (!stopped)
        worker.postMessage({
          op: "response",
          id: r.id,
          connection: r.connection,
          status,
          contentType,
          body: typeof body === "string" ? body : JSON.stringify(body),
        });
    };
    const resetAccess = () => {
      pairing.clear();
      publishRequests();
      newTvInvitation();
    };
    window.addEventListener("top-player:device-key-changed", resetAccess);
    worker.postMessage({ op: "start", ip: deviceIdentity().ip });
    return () => {
      stopped = true;
      window.removeEventListener("top-player:device-key-changed", resetAccess);
      clearTimeout(timeout);
      pairing.clear();
      worker.postMessage({ op: "stop" });
      setTimeout(() => worker.terminate(), 100);
      useTvNetwork.setState({
        status: "Desligado",
        origin: "",
        invitation: null,
        requests: [],
      });
    };
  }, [enabled]);
}
