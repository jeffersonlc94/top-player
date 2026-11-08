import { create } from "zustand";
import { useEffect } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { deviceIdentity } from "../services/device";
import { sourceConfiguration } from "../security/configuration";
import { TvPairing } from "./pairing";
import { phonePage, phoneScript } from "./page";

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
    const identity = deviceIdentity();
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
      let status = 200,
        body: unknown = {},
        contentType = "application/json; charset=utf-8";
      try {
        const token = String(r.headers.authorization || "").replace(
          /^Bearer /,
          "",
        );
        if (r.method === "GET" && r.path === "/") {
          body = phonePage;
          contentType = "text/html; charset=utf-8";
        } else if (r.method === "GET" && r.path === "/panel.js") {
          body = phoneScript;
          contentType = "text/javascript; charset=utf-8";
        } else if (r.method === "GET" && r.path === "/api/health") {
          body = { app: "TOP PLAYER", version: "1.10.0", server: "tv" };
        } else if (r.path === "/api/pair" && r.method === "POST") {
          const { deviceKey } = JSON.parse(r.body);
          if (retryAt && Date.now() >= retryAt) {
            failedKeys = 0;
            retryAt = 0;
          }
          if (retryAt) {
            status = 429;
            body = { error: "Muitas tentativas. Aguarde um minuto." };
          } else if (typeof deviceKey !== "string" ||
                     deviceKey.trim() !== identity.pin) {
            if (++failedKeys >= 5) retryAt = Date.now() + 60000;
            status = 403;
            body = { error: "Device Key incorreta." };
          } else {
            const access = pairing.claim(null, true);
            pairing.approve(access.session, true);
            failedKeys = 0;
            body = { session: access.session };
          }
        } else if (r.path === "/api/pair" && r.method === "GET") {
          const s = pairing.get(token);
          body = { status: s.status, code: s.code };
          publishRequests();
        } else if (!pairing.authorized(token)) {
          status = 403;
          body = { error: "Autorize este celular na TV." };
        } else if (r.path === "/api/sources" && r.method === "GET") {
          body = {
            sources: useStore
              .getState()
              .sources.map((s) => ({ id: s.id, name: s.name, type: s.type })),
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
          status,
          contentType,
          body: typeof body === "string" ? body : JSON.stringify(body),
        });
    };
    worker.postMessage({ op: "start", ip: identity.ip });
    return () => {
      stopped = true;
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
