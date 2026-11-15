import { preferredTrack } from "../src/player/tracks";
import { test, expect, vi } from "vitest";
import {
  matchFileTracks,
  fileLanguage,
  type FileProbe,
} from "../src/player/probeMatching";
import type { Source } from "../src/models";
import {
  publicAddress,
  createMediaProbe,
  normalizeProbe,
} from "../manager/src/mediaProbe";
import { PrivateStorage } from "../manager/src/storage";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const native = [
  {
    type: "AUDIO",
    index: 41,
    language: "pt",
    label: "Português",
    channels: 2,
    sampleRate: 48000,
    codec: "audio/mpeg",
  },
  {
    type: "AUDIO",
    index: 99,
    language: "",
    label: "",
    channels: 2,
    sampleRate: 48000,
    codec: "audio/mpeg",
  },
  { type: "TEXT", index: 8, language: "", label: "" },
  { type: "TEXT", index: 12, language: "", label: "" },
  { type: "TEXT", index: 70, language: "", label: "" },
] as import("../src/player/tracks").Track[];
const file: FileProbe = {
  duration: 6952747,
  format: "matroska,webm",
  tracks: [
    {
      type: "AUDIO",
      language: "pt",
      codec: "aac",
      channels: 2,
      sampleRate: 48000,
    },
    {
      type: "AUDIO",
      language: "en",
      codec: "aac",
      channels: 2,
      sampleRate: 48000,
    },
    ...Array.from({ length: 3 }, () => ({
      type: "TEXT" as const,
      language: "pt-BR",
      codec: "subrip",
    })),
  ],
};
test("Zona de Combate: associação não depende dos índices nem da ordem", () => {
  const a = matchFileTracks(native, file, 6952747),
    b = matchFileTracks(
      native,
      { ...file, tracks: [...file.tracks].reverse() },
      6952747,
    );
  expect(a).toEqual(b);
  expect(a).toContainEqual({
    type: "AUDIO",
    index: 99,
    language: "en",
    method: "unique-assignment",
  });
  expect(a.filter((t) => t.type === "TEXT")).toHaveLength(3);
  expect(
    a
      .filter((t) => t.type === "TEXT")
      .every(
        (t) => t.language === "pt-BR" && t.method === "language-consensus",
      ),
  ).toBe(true);
  expect(a.some((t) => t.index === 41)).toBe(false);
});
test("duas faixas ambíguas de idiomas diferentes continuam sem identificação", () => {
  const a = native
    .filter((t) => t.type === "AUDIO")
    .map((t) => ({ ...t, language: "" }));
  expect(
    matchFileTracks(
      a,
      { ...file, tracks: file.tracks.filter((t) => t.type === "AUDIO") },
      file.duration,
    ),
  ).toEqual([]);
});
test("inventário incompleto, duração incompatível e perfis divergentes não são associados", () => {
  expect(
    matchFileTracks(native, { ...file, duration: 5000 }, file.duration),
  ).toEqual([]);
  expect(
    matchFileTracks(
      native,
      { ...file, tracks: file.tracks.slice(0, 1) },
      file.duration,
    ),
  ).toEqual([]);
  expect(
    matchFileTracks(
      [{ type: "AUDIO", index: 7, label: "", language: "", codec: "dts" }],
      { ...file, tracks: [file.tracks[1]] },
      file.duration,
    ),
  ).toEqual([]);
});
test("language e title são reconhecidos sem aceitar títulos contraditórios", () => {
  expect(fileLanguage(undefined, "INGLES")).toBe("en");
  expect(fileLanguage("por", "pt-BR_Forced")).toBe("pt-BR");
  expect(fileLanguage("por", "Brazilian Portuguese")).toBe("pt-BR");
  expect(fileLanguage("por", "English")).toBe("");
  expect(fileLanguage(undefined, "The English Patient")).toBe("");
});
test("destinos locais, reservados e IPv6 mapeado são bloqueados", () => {
  for (const a of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "192.168.0.4",
    "172.16.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "2001:db8::1",
  ])
    expect(publicAddress(a)).toBe(false);
  expect(publicAddress("8.8.8.8")).toBe(true);
  expect(publicAddress("2606:4700:4700::1111")).toBe(true);
});
test("cache cifrado deduplica análises e rejeita host fora da fonte", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "top-probe-"));
  const storage = new PrivateStorage(dir);
  await storage.init();
  const runner = vi.fn(async () => file);
  const probe = await createMediaProbe(storage, {
    runner,
    validate: async (raw) => ({
      url: new URL(raw),
      address: { address: "8.8.8.8", family: 4 },
    }),
  });
  const source = {
    id: "test",
    enabled: true,
    url: "https://media.example/list",
    allowHttp: false,
  } as Source;
  try {
    const a = await Promise.all([
      probe("tv", source, "https://media.example/film.mkv", file.duration),
      probe("tv", source, "https://media.example/film.mkv", file.duration),
    ]);
    expect(a[0]).toEqual(file);
    expect(runner).toHaveBeenCalledTimes(1);
    await probe("tv", source, "https://media.example/film.mkv", file.duration);
    expect(runner).toHaveBeenCalledTimes(1);
    await expect(
      probe("tv", source, "https://other.example/film", file.duration),
    ).rejects.toThrow();
    expect(runner).toHaveBeenCalledTimes(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("falha do FFprobe também tem cache para evitar tentativas repetidas", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "top-probe-fail-"));
  const storage = new PrivateStorage(dir);
  await storage.init();
  const runner = vi.fn(async () => {
    throw Error();
  });
  const probe = await createMediaProbe(storage, {
    runner,
    validate: async (raw) => ({
      url: new URL(raw),
      address: { address: "8.8.8.8", family: 4 },
    }),
  });
  const source = {
    id: "test",
    enabled: true,
    url: "https://media.example/list",
  } as Source;
  try {
    await expect(
      probe("tv", source, "https://media.example/film", 1000),
    ).rejects.toThrow();
    await expect(
      probe("tv", source, "https://media.example/film", 1000),
    ).rejects.toThrow();
    expect(runner).toHaveBeenCalledTimes(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a faixa escolhida é preservada quando várias legendas têm o mesmo idioma", () => {
  const rows = [3, 4, 5].map((index) => ({
    type: "TEXT" as const,
    index,
    language: "pt-BR",
    label: "Português (Brasil)",
  }));
  expect(preferredTrack(rows, "TEXT", "pt-BR", 5)?.index).toBe(5);
  expect(preferredTrack(rows, "TEXT", "pt-BR")?.index).toBe(3);
});

test("AAC da Samsung corresponde ao AAC do arquivo e associa o inglês sem usar a ordem", () => {
  const duration = 6786000;
  const audio = [
    { type: "AUDIO" as const, index: 1, label: "Português", language: "pt", codec: "AACL", channels: 2 },
    { type: "AUDIO" as const, index: 2, label: "", language: "", codec: "AACL", channels: 2 },
  ];
  expect(matchFileTracks(audio, {
    duration, format: "matroska",
    tracks: [
      { type: "AUDIO", codec: "aac", channels: 2, language: "en" },
      { type: "AUDIO", codec: "aac", channels: 2, language: fileLanguage("por", "Brazilian - por") },
    ],
  }, duration)).toEqual([
    expect.objectContaining({ type: "AUDIO", index: 2, language: "en" }),
  ]);
});
