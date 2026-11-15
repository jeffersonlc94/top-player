import { test, expect } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createManager } from "../manager/src/server";
import { wireGuardProfile } from "../manager/src/wireguard";
import { classify, categoriesFor } from "../src/models/catalog";
import { playbackUrl } from "../src/player/formats";
import { plainSubtitle } from "../src/components/Subtitle";
import { defaults } from "../src/models";
const conf = `[Interface]\nPrivateKey = ${Buffer.alloc(32, 1).toString("base64")}\nAddress = 10.8.0.2/32\n[Peer]\nPublicKey = ${Buffer.alloc(32, 2).toString("base64")}\nAllowedIPs = 0.0.0.0/0\nEndpoint = vpn.example:51820`;
test("perfil rejeita comandos e nunca devolve chave privada", () => {
  const result = wireGuardProfile(conf);
  expect(JSON.stringify(result)).not.toContain(
    Buffer.alloc(32, 1).toString("base64"),
  );
  expect(result.peers[0].endpoint).toBe("vpn.example:51820");
  expect(() => wireGuardProfile(conf + "\nPostUp = calc.exe")).toThrow();
});
test("categorias e formatos respeitam a fonte real", () => {
  expect(
    classify("Canal Cinema", "Filmes", "https://media.example/live/1.ts"),
  ).toBe("live");
  expect(
    classify("Título", "FILMES: AÇÃO", "https://media.example/1.mp4"),
  ).toBe("movie");
  expect(
    classify("Teste S02E03", "Netflix", "https://media.example/episode.mp4"),
  ).toBe("series");
  const m = {
    id: "a",
    sourceId: "s",
    externalId: "1",
    title: "Canal",
    kind: "live" as const,
    category: "Cinema",
    added: 0,
    url: "https://media.example/a.ts",
  };
  expect(categoriesFor([m], "movie")).toEqual([]);
  expect(playbackUrl(m, "hls")).toBe(m.url);
  expect(plainSubtitle("<b>Teste</b><script>texto</script>")).not.toContain(
    "<",
  );
});
test("painel autentica, controla conflitos e cifra dados privados", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "top-manager-"));
  const enrollmentCode = "e".repeat(32);
  const server = await createManager({ directory, enrollmentCode, uploadLimitBytes: 100 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as any,
    base = "http://127.0.0.1:" + address.port,
    id = "12345678-1234-1234-1234-123456789012",
    key = "a".repeat(32),
    route = "/api/devices/" + id;
  const call = (p: string, method = "GET", body?: unknown, auth = key) =>
    fetch(base + p, {
      method,
      headers: {
        Authorization: "Bearer " + auth,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const source = {
      id: "test",
      name: "Fonte",
      url: "https://media.example/list.m3u",
      type: "m3u",
      kind: "live",
      enabled: true,
      allowHttp: false,
      interval: 0,
      password: "synthetic-secret",
    };
    expect(
      (await call("/api/register", "POST", {
        id, key, configuration: { sources: [source] },
      })).status,
    ).toBe(403);
    expect(
      (
        await call("/api/register", "POST", {
          id,
          key,
          enrollmentCode,
          configuration: { sources: [source], settings: defaults },
        })
      ).status,
    ).toBe(200);
    expect((await call("/api/register", "POST", {
      id: "another-device-id", key, enrollmentCode, configuration: { sources: [] },
    })).status).toBe(403);
    expect((await call(route, "GET", undefined, "b".repeat(32))).status).toBe(
      401,
    );
    let result = await (await call(route)).json();
    expect(result.configuration.sources).toHaveLength(1);
    expect(
      (
        await call(route + "/configuration", "PUT", {
          version: 0,
          configuration: result.configuration,
        })
      ).status,
    ).toBe(409);
    expect(
      (await call(route + "/vpn", "POST", { config: conf, name: "Teste" }))
        .status,
    ).toBe(200);
    result = await (await call(route)).json();
    expect(JSON.stringify(result.vpn)).not.toContain(
      Buffer.alloc(32, 1).toString("base64"),
    );
    expect(
      (await readFile(path.join(directory, "devices.enc"))).toString(),
    ).not.toContain("synthetic-secret");
    expect(
      (
        await call(route + "/upload", "POST", {
          name: "test.m3u",
          content: "#EXTM3U\n#EXTINF:-1,Teste\nhttps://media.example/live.ts",
        })
      ).status,
    ).toBe(200);
    result = await (await call(route)).json();
    expect(result.configuration.sources).toHaveLength(2);
    expect((await call(route + "/upload", "POST", {
      name: "segunda.m3u", content: "#EXTM3U\n#EXTINF:-1,Teste\nhttps://media.example/live.ts",
    })).status).toBe(413);
    expect((await (await call(route)).json()).configuration.sources).toHaveLength(2);
    expect((await fetch(base + "/")).status).toBe(200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
