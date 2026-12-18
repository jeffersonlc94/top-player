import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { db, replaceCatalog, loadCatalog, loadEpisodes, rechunkCatalog, seriesKeysFor, isEpisodeChunk, foldArtworkOverlays } from "../src/database/db";
import type { Media } from "../src/models";

const series = (n: number): Media => ({
  id: `ep:series:${n}`, sourceId: "ep", externalId: `s${n}`, title: `SÃ©rie ${n}`,
  kind: "series", category: "SÃ©ries", added: 1,
});
const episode = (n: number, e: number): Media => ({
  id: `ep:series:${n}:e${e}`, sourceId: "ep", externalId: `s${n}e${e}`, title: `SÃ©rie ${n} E${e}`,
  kind: "series", category: "SÃ©ries", added: 1, series: `SÃ©rie ${n}`, seriesId: `ep:series:${n}`,
  season: 1, episode: e, url: `https://cdn.example/${n}/${e}.mp4`, image: e === 1 ? `https://img.example/${n}.jpg` : undefined,
});
const movie = (n: number): Media => ({
  id: `ep:movie:${n}`, sourceId: "ep", externalId: `m${n}`, title: `Filme ${n}`,
  kind: "movie", category: "Filmes", added: 1, url: `https://cdn.example/m${n}.mp4`,
});
const catalog = () => [
  ...Array.from({ length: 30 }, (_, i) => movie(i)),
  ...Array.from({ length: 300 }, (_, s) => [series(s), ...Array.from({ length: 10 }, (_, e) => episode(s, e + 1))]).flat(),
];

beforeEach(async () => {
  await db.media.clear();
  await db.catalog.clear();
  await db.sources.clear();
  await db.sources.put({ id: "ep", name: "Teste", type: "xtream", url: "https://host.example", enabled: true, kind: "series", allowHttp: false, interval: 0 });
});

it("abre o catÃ¡logo sem episÃ³dios e carrega os da sÃ©rie pedida", async () => {
  await replaceCatalog("ep", catalog());
  const keys = (await db.catalog.toCollection().primaryKeys()) as string[];
  expect(keys.some(isEpisodeChunk)).toBe(true);
  const opened = await loadCatalog();
  expect(opened.filter((m) => m.episode)).toHaveLength(0);
  expect(opened.filter((m) => m.kind === "series")).toHaveLength(300);
  // A capa da sÃ©rie vem do primeiro episÃ³dio, jÃ¡ que eles nÃ£o sobem na abertura.
  expect(opened.find((m) => m.id === "ep:series:7")?.image).toBe("https://img.example/7.jpg");
  const { items } = await loadEpisodes(seriesKeysFor(series(7)));
  const own = items.filter((m) => m.seriesId === "ep:series:7");
  expect(own.map((m) => m.episode)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  // Cada bloco de episÃ³dios tem no mÃ¡ximo 800 itens: abrir uma sÃ©rie nÃ£o lÃª o catÃ¡logo todo.
  expect(items.length).toBeLessThanOrEqual(800);
});

it("mantÃ©m o progresso do episÃ³dio ao carregÃ¡-lo sob demanda", async () => {
  await replaceCatalog("ep", catalog());
  await db.media.put({ ...episode(3, 2), position: 120000, lastWatched: 5 });
  const { items } = await loadEpisodes(seriesKeysFor(series(3)));
  expect(items.find((m) => m.id === "ep:series:3:e2")).toMatchObject({ position: 120000 });
});

it("converte um catÃ¡logo antigo sem perder episÃ³dios", async () => {
  const rows = catalog();
  await rechunkCatalog("ep", rows);
  expect((await db.sources.get("ep"))?.catalogLayout).toBe(2);
  const { items } = await loadEpisodes(seriesKeysFor(series(299)));
  expect(items.filter((m) => m.seriesId === "ep:series:299")).toHaveLength(10);
});

it("leva a capa conferida para o catálogo e mantém o que é do usuário", async () => {
  await replaceCatalog("ep", catalog());
  await db.media.bulkPut([
    { ...movie(1), image: "https://img.example/capa1.jpg", artworkChecked: 9, favorite: false },
    { ...movie(2), image: "https://img.example/capa2.jpg", artworkChecked: 9, favorite: true },
  ]);
  expect(await foldArtworkOverlays(1)).toBe(1);
  expect(await db.media.get("ep:movie:1")).toBeUndefined();
  expect(await db.media.get("ep:movie:2")).toMatchObject({ favorite: true });
  const opened = await loadCatalog();
  expect(opened.find((m) => m.id === "ep:movie:1")).toMatchObject({ image: "https://img.example/capa1.jpg", artworkChecked: 9 });
  expect(opened.find((m) => m.id === "ep:movie:2")).toMatchObject({ favorite: true });
});
