import { fileLanguage, type FileProbe } from "./probeMatching";

const limit = 256 * 1024;
const text = new TextDecoder();

function matroska(data: Uint8Array): FileProbe | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const vint = (offset: number, keepMarker = false) => {
    const first = data[offset];
    if (!first) throw Error("EBML inválido");
    let marker = 128,
      count = 1;
    while (!(first & marker)) {
      marker >>= 1;
      count++;
    }
    if (offset + count > data.length || (keepMarker && count > 4))
      throw Error("EBML incompleto");
    let value = keepMarker ? first : first & (marker - 1);
    let unknown = !keepMarker && value === marker - 1;
    for (let i = 1; i < count; i++) {
      value = value * 256 + data[offset + i];
      unknown &&= data[offset + i] === 255;
    }
    return { value: unknown ? Infinity : value, next: offset + count };
  };
  function* children(start: number, end: number) {
    while (start < end) {
      const id = vint(start, true);
      const size = vint(id.next);
      const finish = size.next + size.value;
      yield {
        id: id.value,
        start: size.next,
        end: Math.min(finish, end),
        complete: finish <= end,
      };
      start = finish;
    }
  }
  type Element =
    ReturnType<typeof children> extends Generator<infer T> ? T : never;
  const uint = ({ start, end }: Element) =>
    data.subarray(start, end).reduce((n, b) => n * 256 + b, 0);
  const float = ({ start, end }: Element) =>
    end - start === 4
      ? view.getFloat32(start)
      : end - start === 8
        ? view.getFloat64(start)
        : 0;
  const string = ({ start, end }: Element) =>
    text.decode(data.subarray(start, Math.min(end, start + 512)));
  const root = children(0, data.length);
  if (root.next().value?.id !== 0x1a45dfa3) return;
  const segment = root.next().value;
  if (segment?.id !== 0x18538067) return;
  let scale = 1000000,
    duration = 0;
  let tracks: FileProbe["tracks"] | undefined;
  for (const entry of children(segment.start, segment.end)) {
    if (entry.id === 0x1549a966 && entry.complete) {
      for (const field of children(entry.start, entry.end)) {
        if (field.id === 0x2ad7b1) scale = uint(field);
        if (field.id === 0x4489) duration = float(field);
      }
    }
    if (entry.id === 0x1654ae6b && entry.complete) {
      tracks = [];
      for (const row of children(entry.start, entry.end)) {
        if (row.id !== 0xae || !row.complete) continue;
        let kind = 0,
          codec = "",
          language = "",
          ietf = "",
          name = "";
        let channels: number | undefined, sampleRate: number | undefined;
        for (const field of children(row.start, row.end)) {
          if (field.id === 0x83) kind = uint(field);
          if (field.id === 0x86) codec = string(field);
          if (field.id === 0x22b59c) language = string(field);
          if (field.id === 0x22b59d) ietf = string(field);
          if (field.id === 0x536e) name = string(field);
          if (field.id === 0xe1)
            for (const audio of children(field.start, field.end)) {
              if (audio.id === 0x9f) channels = uint(audio);
              if (audio.id === 0xb5) sampleRate = float(audio);
            }
        }
        if (kind !== 2 && kind !== 17) continue;
        const codecName = codec.startsWith("A_AAC")
          ? "aac"
          : (
              {
                A_AC3: "ac3",
                A_EAC3: "eac3",
                A_DTS: "dts",
                A_OPUS: "opus",
                A_FLAC: "flac",
                S_TEXT_UTF8: "subrip",
                S_TEXT_ASS: "ass",
              } as Record<string, string>
            )[codec.replace("/", "_")];
        tracks.push({
          type: kind === 2 ? "AUDIO" : "TEXT",
          codec: codecName,
          channels,
          sampleRate,
          language: fileLanguage(ietf || language, name),
        });
      }
    }
    if (duration && tracks?.length)
      return {
        duration: (duration * scale) / 1000000,
        format: "matroska",
        tracks,
      };
    if (entry.id === 0x1f43b675) break;
  }
}

function mp4(data: Uint8Array): FileProbe | number | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  function* boxes(start: number, end: number) {
    while (start + 8 <= end) {
      const size = view.getUint32(start);
      const name = text.decode(data.subarray(start + 4, start + 8));
      const header = size === 1 ? 16 : 8;
      if (start + header > end) return;
      const length = size === 1 ? Number(view.getBigUint64(start + 8)) : size;
      if (!Number.isSafeInteger(length) || length < header) return;
      yield { name, start: start + header, end: start + length };
      start += length;
    }
  }
  type Box = ReturnType<typeof boxes> extends Generator<infer T> ? T : never;
  const contents = (box: Box) =>
    [...boxes(box.start, box.end)].filter((child) => child.end <= box.end);
  for (const box of boxes(0, data.length)) {
    if (box.name === "mdat" && box.end > data.length) return box.end;
    if (box.name !== "moov" || box.end > data.length) continue;
    const children = contents(box);
    const movie = children.find((child) => child.name === "mvhd");
    if (!movie) return;
    const extended = data[movie.start] === 1;
    const time = movie.start + (extended ? 20 : 12);
    if (time + (extended ? 12 : 8) > movie.end) return;
    const scale = view.getUint32(time);
    const duration = extended
      ? Number(view.getBigUint64(time + 4))
      : view.getUint32(time + 4);
    if (!scale || !duration) return;
    const tracks: FileProbe["tracks"] = [];
    for (const track of children.filter((child) => child.name === "trak")) {
      const media = contents(track).find((child) => child.name === "mdia");
      if (!media) continue;
      const fields = contents(media);
      const handler = fields.find((field) => field.name === "hdlr");
      const header = fields.find((field) => field.name === "mdhd");
      if (!handler || handler.start + 12 > handler.end || !header) continue;
      const type = text.decode(
        data.subarray(handler.start + 8, handler.start + 12),
      );
      if (type !== "soun" && !["text", "subt", "sbtl"].includes(type)) continue;
      const index = header.start + (data[header.start] === 1 ? 32 : 20);
      if (index + 2 > header.end) continue;
      const language = view.getUint16(index);
      const code = String.fromCharCode(
        96 + ((language >> 10) & 31),
        96 + ((language >> 5) & 31),
        96 + (language & 31),
      );
      tracks.push({
        type: type === "soun" ? "AUDIO" : "TEXT",
        language: fileLanguage(code, ""),
      });
    }
    return { duration: (duration / scale) * 1000, format: "mov,mp4", tracks };
  }
}

async function readHeader(
  address: URL,
  start: number,
  signal: AbortSignal,
  budget = limit,
) {
  const response = await fetch(address, {
    headers: { Range: "bytes=" + start + "-" + (start + budget - 1) },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  const reader = response.body?.getReader();
  if (!reader) return;
  const data = new Uint8Array(budget);
  let length = 0;
  try {
    if (!response.ok || (start && response.status !== 206)) return;
    while (length < budget) {
      const { value, done } = await reader.read();
      if (done) break;
      const part = value.subarray(0, budget - length);
      data.set(part, length);
      length += part.byteLength;
      if (length < 8) continue;
      const ebml =
        data[0] === 0x1a &&
        data[1] === 0x45 &&
        data[2] === 0xdf &&
        data[3] === 0xa3;
      if (
        !ebml &&
        !["ftyp", "moov", "free", "wide", "skip", "mdat"].includes(
          text.decode(data.subarray(4, 8)),
        )
      )
        return;
      try {
        const header = data.subarray(0, length);
        const result = ebml ? matroska(header) : mp4(header);
        if (result) return result;
      } catch {
        // The metadata box may still be incomplete.
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function probeVideoHeader(url: string, signal: AbortSignal) {
  const address = new URL(url);
  if (
    !["http:", "https:"].includes(address.protocol) ||
    address.username ||
    address.password
  )
    return;
  const first = await readHeader(address, 0, signal);
  if (typeof first !== "number") return first;
  // An MP4 can place its movie metadata immediately after the media-data box.
  const next = await readHeader(address, first, signal);
  return typeof next === "number" ? undefined : next;
}
