import { test, expect } from "vitest";
import {
  normalizeTracks,
  preferredTrack,
  languageName,
} from "../src/player/tracks";
import {
  epgIndex,
  channelProgrammes,
  currentNext,
} from "../src/epg/association";
import { parseXMLTV } from "../src/epg/xmltv";
import { exactMetadataMatch } from "../src/services/metadataMatching";
import type { Media } from "../src/models";
const media: Media = {
  id: "m",
  sourceId: "s",
  externalId: "1",
  title: "Canal Teste",
  kind: "live",
  category: "Notícias",
  added: 0,
};
test("idiomas Samsung JSON e HTML5 sem inventar região", () => {
  const tracks = normalizeTracks([
    { type: "VIDEO", index: 0 },
    { type: "AUDIO", index: 1, extra_info: '{"language":"por"}' },
    { type: "AUDIO", index: 2, extra_info: { language: "pt-PT" } },
    { type: "TEXT", index: 3, extra_info: '{"track_lang":"pt-BR"}' },
    { type: "TEXT", index: 4, extra_info: "malformado" },
  ]);
  expect(tracks.map((t) => t.label)).toEqual([
    "Português",
    "Português (Portugal)",
    "Português (Brasil)",
    "Idioma não identificado · legenda 5",
  ]);
  expect(preferredTrack(tracks, "AUDIO", "pt-BR")?.index).toBe(1);
  expect(preferredTrack(tracks, "TEXT", "pt-BR")?.index).toBe(3);
  expect(preferredTrack(tracks, "TEXT", "es")).toBeUndefined();
  expect(languageName("und")).toBe("");
});
test("XMLTV associa id e nomes únicos, preserva fuso e evita nomes ambíguos", async () => {
  const xml =
    '<tv><channel id="channel.id"><display-name>Canal Teste</display-name></channel><programme channel="channel.id" start="20261106120000 -0300" stop="20261106130000 -0300"><title>Agora</title></programme><programme channel="channel.id" start="20261106130000 -0300" stop="20261106140000 -0300"><title>Depois</title></programme></tv>';
  const rows = await parseXMLTV(xml, "s");
  const index = epgIndex(rows);
  expect(channelProgrammes(index, media)).toHaveLength(2);
  expect(
    currentNext(
      channelProgrammes(index, media),
      Date.parse("2026-11-06T15:30:00Z"),
    ).current?.title,
  ).toBe("Agora");
  expect(
    currentNext(
      channelProgrammes(index, media),
      Date.parse("2026-11-06T15:30:00Z"),
    ).next?.title,
  ).toBe("Depois");
  expect(
    channelProgrammes(
      epgIndex([...rows, { ...rows[0], id: "another", channel: "other" }]),
      media,
    ),
  ).toEqual([]);
  expect(
    channelProgrammes(epgIndex(rows, 60), { ...media, tvgId: "CHANNEL.ID" })[0]
      .start,
  ).toBe(rows[0].start + 3600000);
});
test("metadados exigem correspondência única e respeitam ano", () => {
  const item = {
    ...media,
    kind: "movie" as const,
    title: "Filme (2020)",
    year: "2020",
  };
  expect(
    exactMetadataMatch(
      [
        { name: "Filme", year: "2020", stream_id: 1 },
        { name: "Filme", year: "2021", stream_id: 2 },
      ],
      item,
    )?.stream_id,
  ).toBe(1);
  expect(
    exactMetadataMatch(
      [
        { name: "Filme", year: "2020" },
        { name: "Filme", year: "2020" },
      ],
      item,
    ),
  ).toBeUndefined();
  expect(
    exactMetadataMatch([{ name: "Outro Filme", year: "2020" }], item),
  ).toBeUndefined();
});
