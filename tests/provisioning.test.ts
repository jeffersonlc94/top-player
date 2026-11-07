import "fake-indexeddb/auto";
import { beforeEach, it, expect, vi } from "vitest";
import {
  validateProvisionedSource,
  receiveProvisioning,
} from "../src/services/provisioning";
import { db } from "../src/database/db";
const source = {
  id: "setup-test",
  name: "Fonte sintética",
  type: "m3u",
  url: "https://media.example/list.m3u",
  epg: "https://media.example/epg.xml",
  allowHttp: false,
  username: "synthetic-user",
  password: "synthetic-password",
};
beforeEach(async () => {
  await db.sources.clear();
  vi.unstubAllGlobals();
  const storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  });
});
it("valida origem e não ativa HTTP sem autorização", () => {
  expect(() =>
    validateProvisionedSource({
      ...source,
      url: "http://media.example/list.m3u",
    }),
  ).toThrow();
  expect(() =>
    validateProvisionedSource({ ...source, url: "file:///secret" }),
  ).toThrow();
  expect(() =>
    validateProvisionedSource({ ...source, password: {} }),
  ).toThrow();
});
it("persiste uma vez sem transferir credenciais no comprovante", async () => {
  const requests: any[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) => {
      requests.push({ url: String(url), options });
      return new Response(
        JSON.stringify(String(url).endsWith("/config") ? { source } : {}),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }),
  );
  const endpoint = "http://192.168.1.20:8789/synthetic-token/config";
  expect((await receiveProvisioning(endpoint))?.id).toBe(source.id);
  expect((await db.sources.get(source.id))?.password).toBe(
    "synthetic-password",
  );
  expect(requests[1].options.body).toBe('{"phase":"saved"}');
  await receiveProvisioning(endpoint);
  expect(requests).toHaveLength(2);
});
it("não altera o banco quando a origem falha", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 404 })),
  );
  expect(
    await receiveProvisioning("http://192.168.1.20:8789/config"),
  ).toBeUndefined();
  expect(await db.sources.count()).toBe(0);
});

it("configuração inicial não sobrescreve fonte e diagnóstico existentes ao atualizar o aplicativo", async () => {
  const saved = {
    ...validateProvisionedSource(source),
    classificationVersion: 2,
    updated: 123,
    categories: [
      { id: "7", key: "scoped", kind: "live" as const, name: "Notícias" },
    ],
  };
  await db.sources.put(saved);
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(
    await receiveProvisioning("http://192.168.1.20:8789/new/config"),
  ).toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
  expect(await db.sources.get(saved.id)).toEqual(saved);
});
