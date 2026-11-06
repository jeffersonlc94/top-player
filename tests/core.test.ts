import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { parseM3U, attributes } from "../src/providers/M3UProvider";
import { parseXMLTV, xmltvTime, nowNext } from "../src/epg/xmltv";
import { db, replaceCatalog, trimCache, loadCatalog } from "../src/database/db";
import { nextFocus } from "../src/navigation/focus";
import { retryDelay } from "../src/player/PlayerAdapter";
import { MockPlayerAdapter } from "../src/player/MockPlayerAdapter";
import { SamsungAvPlayAdapter } from "../src/player/SamsungAvPlayAdapter";
import { authenticated, publicIP, destination } from "../gateway/src/security";
import { validUrl } from "../src/security/urls";
import type { Source } from "../src/models";
const source: Source = {
  id: "s",
  name: "Teste",
  type: "m3u",
  url: "https://media.example/catalog",
  enabled: true,
  kind: "live",
  allowHttp: false,
  interval: 0,
};
const fixture =
  '#EXTM3U\n#EXTINF:-1 group-title="TV, notícias" tvg-id="one" tvg-name="Canal" tvg-logo="https://media.example/logo.png",Canal um\nhttps://media.example/live.m3u8\n#EXTINF:-1 group-title="Filmes",Filme sintético\nhttps://media.example/movie.mp4\n#EXTINF:-1,História S01E02\nhttps://media.example/episode.mp4\n#EXTINF:-1,Inválido\nfile:///etc/passwd';
describe("M3U e catálogo", () => {
  it("extrai atributos fora de ordem", () => {
    expect(attributes('tvg-name="A" group-title="B"')["group-title"]).toBe("B");
  });
  it("normaliza e ignora entradas inválidas", async () => {
    const rows = await parseM3U(fixture, source);
    expect(rows).toHaveLength(4);
    expect(rows[0].title).toBe("Canal um");
    expect(rows[0].category).toBe("TV, notícias");
    expect(rows[1].kind).toBe("movie");
    expect(rows[2]).toMatchObject({
      kind: "series",
      series: "História",
      season: 1,
      episode: 2,
    });
  });
  it("não confunde HLS com catálogo", async () => {
    await expect(
      parseM3U("#EXTM3U\n#EXT-X-TARGETDURATION:6", source),
    ).rejects.toThrow("HLS");
  });
  it("preserva canais distintos que compartilham identificador de EPG", async () => {
    expect(
      await parseM3U(
        fixture +
          '\n#EXTINF:-1 tvg-id="one",Duplicado\nhttps://media.example/other',
        source,
      ),
    ).toHaveLength(5);
  });
});
describe("XMLTV", () => {
  it("interpreta fuso explícito", () => {
    expect(xmltvTime("20261106120000 -0300")).toBe(Date.UTC(2026, 10, 6, 15));
  });
  it("importa e associa atual/próximo", async () => {
    const xml =
      '<tv><programme channel="one" start="20261106120000 -0300" stop="20261106130000 -0300"><title>Programa A</title></programme><programme channel="one" start="20261106130000 -0300" stop="20261106140000 -0300"><title>Programa B</title></programme></tv>';
    const rows = await parseXMLTV(xml, "s");
    const guide = nowNext(rows, "one", Date.UTC(2026, 10, 6, 15, 30));
    expect(guide.current?.title).toBe("Programa A");
    expect(guide.next?.title).toBe("Programa B");
    expect(nowNext(rows, "missing").current).toBeUndefined();
  });
  it("rejeita entidades XML", async () => {
    await expect(parseXMLTV("<!DOCTYPE tv []><tv/>", "s")).rejects.toThrow();
  });
});
describe("persistência", () => {
  beforeEach(async () => {
    await db.media.clear();
    await db.catalog.clear();
    await db.epg.clear();
  });
  it("mantém favorito e retomada após reimportação", async () => {
    const rows = await parseM3U(fixture, source);
    await replaceCatalog("s", rows);
    await db.media.put({
      ...rows[1],
      favorite: true,
      position: 125000,
      lastWatched: 10,
    });
    await replaceCatalog("s", rows);
    expect(await db.media.get(rows[1].id)).toMatchObject({
      favorite: true,
      position: 125000,
      lastWatched: 10,
    });
  });
  it("remove cache sem apagar favorito ou histórico", async () => {
    const rows = await parseM3U(fixture, source);
    await replaceCatalog("s", rows);
    await db.media.put({ ...rows[0], favorite: true });
    await db.media.put({ ...rows[1], lastWatched: 10 });
    await trimCache(0);
    expect(await db.media.count()).toBe(2);
  });
});
describe("controle e player", () => {
  it("seleciona próximo foco pela direção", () => {
    expect(
      nextFocus(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 0, y: 100 },
        ],
        0,
        "ArrowRight",
      ),
    ).toBe(1);
    expect(
      nextFocus(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 0, y: 100 },
        ],
        0,
        "ArrowDown",
      ),
    ).toBe(2);
  });
  it("limita backoff", () => {
    expect([0, 1, 2, 3, 20].map(retryDelay)).toEqual([
      1000, 2000, 4000, 8000, 8000,
    ]);
  });
  it("mock mantém posição de retomada", async () => {
    const p = new MockPlayerAdapter();
    await p.open("test", 123);
    expect(p.position()).toBe(123);
    p.seek(200);
    expect(p.position()).toBe(200);
  });
  it("AVPlay aplica buffer em IDLE e não seek em live", async () => {
    const api = {
      open: vi.fn(),
      getState: () => "IDLE",
      setDisplayRect: vi.fn(),
      setDisplayMethod: vi.fn(),
      setListener: vi.fn(),
      setBufferingParam: vi.fn(),
      prepareAsync: (success: () => void) => success(),
      play: vi.fn(),
      seekTo: vi.fn(),
      close: vi.fn(),
    };
    vi.stubGlobal("window", { webapis: { avplay: api } });
    const p = new SamsungAvPlayAdapter({
      initialBuffer: 5,
      resumeBuffer: 10,
      live: true,
      onStatus: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    });
    await p.open("https://media.example/live", 5000);
    expect(api.setBufferingParam).toHaveBeenCalledWith(
      "PLAYER_BUFFER_FOR_PLAY",
      "PLAYER_BUFFER_SIZE_IN_SECOND",
      5,
    );
    expect(api.seekTo).not.toHaveBeenCalled();
    p.dispose();
    expect(api.close).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
describe("segurança gateway", () => {
  it("exige autenticação válida", () => {
    const t = "x".repeat(24);
    expect(authenticated("Bearer " + t, t)).toBe(true);
    expect(authenticated("Bearer wrong", t)).toBe(false);
    expect(authenticated(undefined, t)).toBe(false);
  });
  it("bloqueia IPs privados e IPv6 sem autorização", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "169.254.169.254",
      "172.16.0.1",
      "192.168.1.1",
      "::1",
      "::ffff:127.0.0.1",
    ])
      expect(publicIP(ip)).toBe(false);
    expect(publicIP("8.8.8.8")).toBe(true);
  });
  it("rejeita destino fora da allowlist antes do DNS", async () => {
    await expect(
      destination("https://example.org", new Set(["media.example"])),
    ).rejects.toThrow();
  });
  it("rejeita HTTP sem consentimento e credenciais na URL", () => {
    expect(() => validUrl("http://media.example")).toThrow();
    expect(validUrl("http://media.example", true).protocol).toBe("http:");
    expect(() => validUrl("https://user:secret@media.example")).toThrow();
  });
});

import { pruneImages } from "../src/cache/images";
describe("cache de posters", () => {
  it("remove imagens menos recentes para respeitar limite", async () => {
    await db.images.clear();
    await db.images.bulkPut([
      {
        url: "https://media.example/a",
        blob: new Blob(["a"]),
        size: 1,
        touched: 1,
      },
      {
        url: "https://media.example/b",
        blob: new Blob(["b"]),
        size: 1,
        touched: 2,
      },
    ]);
    await pruneImages(1);
    expect(await db.images.get("https://media.example/a")).toBeUndefined();
    expect(await db.images.get("https://media.example/b")).toBeDefined();
  });
});

it("aceita declaração XMLTV externa sem resolver o DTD", async () => {
  const rows = await parseXMLTV(
    '<!DOCTYPE tv SYSTEM "https://invalid.example/xmltv.dtd"><tv><programme channel="test" start="20261106120000 -0300" stop="20261106130000 -0300"><title>Programa sintético</title></programme></tv>',
    "test",
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].title).toBe("Programa sintético");
});
