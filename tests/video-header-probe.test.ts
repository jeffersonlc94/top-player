import { afterEach, expect, test, vi } from "vitest";
import { probeVideoHeader } from "../src/player/videoHeaderProbe";

afterEach(() => vi.unstubAllGlobals());

test("busca a caixa moov após os dados do MP4 e lê o idioma de áudio", async () => {
  const box = (name: string, data: Buffer) => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length + 8);
    header.write(name, 4, "ascii");
    return Buffer.concat([header, data]);
  };
  const header = Buffer.alloc(24);
  header.writeUInt32BE(1000, 12);
  header.writeUInt32BE(6786000, 16);
  const handler = Buffer.alloc(12);
  handler.write("soun", 8);
  const stream = (tag: string) => {
    const media = Buffer.alloc(24);
    media.writeUInt16BE(
      ((tag.charCodeAt(0) - 96) << 10) |
        ((tag.charCodeAt(1) - 96) << 5) |
        (tag.charCodeAt(2) - 96),
      20,
    );
    return box(
      "trak",
      box("mdia", Buffer.concat([box("mdhd", media), box("hdlr", handler)])),
    );
  };
  const ftyp = box("ftyp", Buffer.from("isom"));
  const mdat = box("mdat", Buffer.alloc(0));
  mdat.writeUInt32BE(500 * 1024);
  const offset = ftyp.length + 500 * 1024;
  const moov = box(
    "moov",
    Buffer.concat([box("mvhd", header), stream("por"), stream("eng")]),
  );
  const fetcher = vi.fn(
    async (_url: URL, options: RequestInit) =>
      new Response(
        new Uint8Array(
          new Headers(options.headers).get("Range")?.startsWith("bytes=0-")
            ? Buffer.concat([ftyp, mdat])
            : moov,
        ),
        { status: 206 },
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  expect(
    await probeVideoHeader(
      "https://media.example/movie.mp4",
      new AbortController().signal,
    ),
  ).toMatchObject({
    duration: 6786000,
    tracks: [
      { type: "AUDIO", language: "pt" },
      { type: "AUDIO", language: "en" },
    ],
  });
  expect(new Headers(fetcher.mock.calls[1][1].headers).get("Range")).toBe(
    "bytes=" + offset + "-" + (offset + 262143),
  );
});
