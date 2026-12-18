import { useStore } from "../app/store";
import { db } from "../database/db";
import { deviceIdentity } from "./device";
import {
  sourceConfiguration,
  settingsConfiguration,
} from "../security/configuration";
export function startManagement() {
  let stopped = false,
    timer: ReturnType<typeof setTimeout>,
    base = "",
    registered = false,
    running = false,
    lastSnapshot = "";
  const snapshot = (state: ReturnType<typeof useStore.getState>) =>
    JSON.stringify({
      sources: state.sources.map(({ updated, epgUpdated, ...s }) => s),
      settings: settingsConfiguration(state.settings),
    });
  const cycle = async () => {
    if (stopped || running) return;
    running = true;
    try {
      const state = useStore.getState();
      if (!state.settings.managerUrl) {
        if (state.managerStatus !== "Desconectado")
          useStore.setState({ managerStatus: "Desconectado" });
        return;
      }
      const url = new URL(state.settings.managerUrl);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw Error();
      if (base !== url.origin) {
        base = url.origin;
        registered = false;
      }
      const identity = deviceIdentity();
      const enrollmentCode = new URLSearchParams(url.hash.slice(1)).get("inscricao");
      if (enrollmentCode && url.protocol !== "https:") throw Error();
      const request = async (route: string, method = "GET", data?: unknown) => {
        const response = await fetch(base + route, {
          method,
          headers: {
            Authorization: "Bearer " + identity.key,
            "Content-Type": "application/json",
          },
          body: data === undefined ? undefined : JSON.stringify(data),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error();
        return response.json();
      };
      if (!registered) {
        await request("/api/register", "POST", {
          id: identity.id,
          key: identity.key,
          enrollmentCode: enrollmentCode || undefined,
          configuration: {
            sources: state.sources,
            settings: settingsConfiguration(state.settings),
          },
          info: { mac: identity.mac },
        });
        registered = true;
      }
      const route = "/api/devices/" + identity.id;
      if (state.busy || state.catalogLoading) {
        await request(route + "/status", "POST", {
          items: state.items.length,
          programmes: state.epg.length,
          busy: true,
          version: __APP_VERSION__,
        });
        if (useStore.getState().settings.managerUrl === state.settings.managerUrl)
          useStore.setState({ managerStatus: "Conectado ao painel" });
        return;
      }
      const change = await request(
        route + "/changes?since=" + state.settings.managerRevision,
      );
      if (
        !change.configuration &&
        lastSnapshot &&
        snapshot(state) !== lastSnapshot
      ) {
        await request(route + "/configuration", "PUT", {
          version: state.settings.managerRevision,
          configuration: {
            sources: state.sources,
            settings: settingsConfiguration(state.settings),
          },
        });
        lastSnapshot = snapshot(state);
        return;
      }
      if (change.configuration) {
        const incoming = change.configuration.sources.map(sourceConfiguration);
        const preferences = settingsConfiguration(
          change.configuration.settings,
        );
        const old = new Map(state.sources.map((s) => [s.id, s]));
        const ids = new Set(incoming.map((s: any) => s.id));
        await db.transaction(
          "rw",
          [
            db.sources,
            db.catalog,
            db.media,
            db.epg,
            db.epgChunks,
            db.epgChannels,
            db.epgState,
          ],
          async () => {
            for (const source of state.sources)
              if (!ids.has(source.id)) {
                await db.sources.delete(source.id);
                await db.catalog.where("sourceId").equals(source.id).delete();
                await db.media.where("sourceId").equals(source.id).delete();
                await db.epg.where("sourceId").equals(source.id).delete();
                await db.epgChunks.where("sourceId").equals(source.id).delete();
                await db.epgChannels
                  .where("sourceId")
                  .equals(source.id)
                  .delete();
                await db.epgState.delete(source.id);
              }
            await db.sources.bulkPut(
              incoming.map((s: any) => {
                const previous = old.get(s.id);
                const same =
                  previous &&
                  ["url", "username", "password", "type", "allowHttp"].every(
                    (k) => (previous as any)[k] === s[k],
                  );
                return {
                  ...s,
                  updated: same ? previous.updated : undefined,
                  epgUpdated: same ? previous.epgUpdated : undefined,
                  classificationVersion: same
                    ? previous.classificationVersion
                    : undefined,
                  categories: same ? previous.categories : undefined,
                  importReport: same ? previous.importReport : undefined,
                };
              }),
            );
          },
        );
        await state.configure({
          ...state.settings,
          ...preferences,
          managerRevision: change.version,
        });
        if (
          JSON.stringify(
            incoming.map(({ updated, epgUpdated, ...s }: any) => s),
          ) !==
          JSON.stringify(
            state.sources.map(({ updated, epgUpdated, ...s }) => s),
          )
        )
          await state.load();
        for (const source of incoming) {
          const previous = old.get(source.id);
          const changed =
            !previous ||
            ["url", "username", "password", "type", "kind", "allowHttp"].some(
              (k) => (previous as any)[k] !== source[k],
            );
          if (source.enabled && changed)
            await useStore.getState().refresh(source);
          else if (source.enabled && source.epg && previous?.epg !== source.epg)
            await useStore.getState().updateEpg(source);
        }
      }
      if (
        JSON.stringify(useStore.getState().vpnProfile) !==
        JSON.stringify(change.vpn || null)
      )
        useStore.setState({ vpnProfile: change.vpn || null });
      const current = useStore.getState();
      lastSnapshot = snapshot(current);
      await request(route + "/status", "POST", {
        items: current.items.length,
        programmes: current.epg.length,
        busy: current.busy,
        version: __APP_VERSION__,
      });
      if (useStore.getState().settings.managerUrl !== state.settings.managerUrl) return;
      if (current.managerStatus !== "Conectado ao painel")
        useStore.setState({ managerStatus: "Conectado ao painel" });
    } catch {
      registered = false;
      if (useStore.getState().managerStatus !== "Painel indisponível")
        useStore.setState({ managerStatus: "Painel indisponível" });
    } finally {
      running = false;
      if (!stopped) timer = setTimeout(cycle, 5000);
    }
  };
  void cycle();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
