import { test, expect, vi } from "vitest";
import { boundedTime, scrubStep, clock } from "../src/components/Timeline";
import { normalizeTracks } from "../src/player/tracks";
import { SamsungAvPlayAdapter } from "../src/player/SamsungAvPlayAdapter";
import { Html5VideoAdapter } from "../src/player/Html5VideoAdapter";

test("proporção HTML5 altera o vídeo e restaura o enquadramento", () => {
  const video = { style: { objectFit: "" }, textTracks: {} } as HTMLVideoElement;
  const player = new Html5VideoAdapter(video, {
    initialBuffer: 0, resumeBuffer: 0, live: false,
    onStatus() {}, onEnd() {}, onError() {},
  });
  player.setAspect("fill");
  expect(video.style.objectFit).toBe("fill");
  player.setAspect("fourThree");
  expect(video.style.width).toBe("75%");
  expect(video.style.left).toBe("12.5%");
  player.setAspect("letterbox");
  expect(video.style.objectFit).toBe("fill");
  expect(video.style.height).toBe("75%");
  expect(video.style.top).toBe("12.5%");
  expect(video.style.width).toBe("100%");
  player.setAspect("original");
  expect(video.style.objectFit).toBe("contain");
  expect(video.style.width).toBe("100%");
  expect(video.style.left).toBe("0%");
});

test("AVPlay reaplica a proporção após preparar e redimensionar sem reabrir", async () => {
  let state = "NONE";
  const calls: string[] = [];
  const api = {
    open: vi.fn(() => { state = "IDLE"; }),
    getState: () => state,
    setDisplayRect: vi.fn(() => { calls.push("rect"); }),
    setDisplayMethod: (mode: string) => calls.push(mode),
    setListener() {},
    prepareAsync: (ready: () => void) => { state = "READY"; ready(); },
    play: () => { state = "PLAYING"; calls.push("play"); },
  };
  vi.stubGlobal("window", { webapis: { avplay: api } });
  try {
    const player = new SamsungAvPlayAdapter({
      initialBuffer: 0, resumeBuffer: 0, live: false,
      onStatus() {}, onEnd() {}, onError() {},
    });
    await player.open("https://example.test/movie.mp4");
    expect(calls.slice(-3)).toEqual(["play", "PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO", "rect"]);
    player.setAspect("fill");
    player.setRect({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(calls.slice(-2)).toEqual(["PLAYER_DISPLAY_MODE_FULL_SCREEN", "rect"]);
    player.setAspect("fourThree");
    expect(api.setDisplayRect).toHaveBeenLastCalledWith(240, 0, 1440, 1080);
    player.setRect({ x: 0, y: 0, width: 960, height: 540 });
    expect(api.setDisplayRect).toHaveBeenLastCalledWith(120, 0, 720, 540);
    player.setAspect("original");
    expect(api.setDisplayRect).toHaveBeenLastCalledWith(0, 0, 960, 540);
    player.setRect({ x: 0, y: 0, width: 1920, height: 1080 });
    player.setAspect("letterbox");
    expect(api.setDisplayRect).toHaveBeenLastCalledWith(0, 135, 1920, 810);
    player.setAspect("original");
    expect(api.setDisplayRect).toHaveBeenLastCalledWith(0, 0, 1920, 1080);
    expect(api.open).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});
test("linha do tempo limita destino e acelera sem alterar a velocidade do vídeo", () => {
  expect(boundedTime(-10, 100)).toBe(0);
  expect(boundedTime(200, 100)).toBe(100);
  expect(scrubStep(0)).toBe(10000);
  expect(scrubStep(1700)).toBe(30000);
  expect(scrubStep(3500)).toBe(120000);
  expect(clock(7199000)).toBe("01:59:59");
});

test("rolar o guia não reaplica o modo nativo nem expande a prévia", () => {
  const setDisplayMethod = vi.fn(), setDisplayRect = vi.fn();
  vi.stubGlobal("window", { webapis: { avplay: {
    getState: () => "PLAYING", setDisplayMethod, setDisplayRect,
  } } });
  try {
    const player = new SamsungAvPlayAdapter({ initialBuffer: 0, resumeBuffer: 0,
      live: true, onStatus() {}, onEnd() {}, onError() {} });
    const preview = { x: 800, y: 120, width: 640, height: 360 };
    player.setRect(preview);
    player.setAspect("letterbox");
    const calls = setDisplayRect.mock.calls.length;
    for (let i = 0; i < 100; i++) player.setRect({ ...preview });
    expect(setDisplayMethod).toHaveBeenCalledTimes(1);
    expect(setDisplayRect).toHaveBeenCalledTimes(calls);
    player.setRect({ ...preview, y: 140 });
    expect(setDisplayMethod).toHaveBeenCalledTimes(1);
    expect(setDisplayRect).toHaveBeenLastCalledWith(800, 140, 640, 360);
    expect(setDisplayRect.mock.calls.every(([, , width]) => width === 640)).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});
test("idioma indefinido não encobre metadado válido de outra propriedade", () => {
  const rows = normalizeTracks([
    {
      type: "AUDIO",
      index: 1,
      language: "und",
      extra_info: '{"language":"unknown","track_lang":"por"}',
    },
    {
      type: "TEXT",
      index: 3,
      extra_info: '{"LANGUAGE":"zxx","LANGUAGE_CODE":"eng"}',
    },
  ]);
  expect(rows.map((t) => t.label)).toEqual(["Português", "Inglês"]);
});
test("busca AVPlay aguarda confirmação, limita destino e rejeita operações simultâneas", async () => {
  let success = () => {};
  const seekTo = vi.fn((_ms: number, ok: () => void) => {
    success = ok;
  });
  vi.stubGlobal("window", {
    webapis: {
      avplay: { getState: () => "PLAYING", getDuration: () => 100000, seekTo },
    },
  });
  try {
    const p = new SamsungAvPlayAdapter({
      initialBuffer: 0,
      resumeBuffer: 0,
      live: false,
      onStatus() {},
      onEnd() {},
      onError() {},
    });
    const task = p.seek(300000);
    expect(seekTo.mock.calls[0][0]).toBe(100000);
    await expect(p.seek(1000)).rejects.toThrow();
    success();
    await task;
  } finally {
    vi.unstubAllGlobals();
  }
});

test("callback tardio de uma busca expirada não libera outra busca em andamento", async () => {
  vi.useFakeTimers();
  const callbacks: (() => void)[] = [];
  vi.stubGlobal("window", {
    webapis: {
      avplay: {
        getState: () => "PLAYING",
        getDuration: () => 100000,
        seekTo: (_n: number, done: () => void) => callbacks.push(done),
      },
    },
  });
  try {
    const p = new SamsungAvPlayAdapter({
      initialBuffer: 0,
      resumeBuffer: 0,
      live: false,
      onStatus() {},
      onError() {},
      onEnd() {},
    });
    const first = expect(p.seek(1000)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10000);
    await first;
    const second = p.seek(2000);
    callbacks[0]();
    await expect(p.seek(3000)).rejects.toThrow();
    callbacks[1]();
    await second;
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

test("legenda ativada não usa modo silencioso que suprime texto na Samsung", () => {
  const setSilentSubtitle = vi.fn(),
    onSubtitle = vi.fn();
  vi.stubGlobal("window", { webapis: { avplay: { setSilentSubtitle } } });
  try {
    const adapter = new SamsungAvPlayAdapter({
      initialBuffer: 0,
      resumeBuffer: 0,
      live: false,
      onStatus() {},
      onEnd() {},
      onError() {},
      onSubtitle,
    });
    adapter.subtitle(true);
    expect(setSilentSubtitle).toHaveBeenLastCalledWith(false);
    adapter.subtitle(false);
    expect(setSilentSubtitle).toHaveBeenLastCalledWith(true);
    expect(onSubtitle).toHaveBeenLastCalledWith("", 0);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("retângulo AVPlay fica dentro da tela e falha nativa não interrompe a interface", () => {
  const setDisplayRect = vi.fn();
  vi.stubGlobal("window", {
    webapis: { avplay: { getState: () => "PLAYING", setDisplayRect, setDisplayMethod() {} } },
  });
  try {
    const p = new SamsungAvPlayAdapter({
      initialBuffer: 0,
      resumeBuffer: 0,
      live: true,
      onStatus() {},
      onEnd() {},
      onError() {},
    });
    p.setRect({ x: -10, y: -1003, width: 2500, height: 2000 });
    expect(setDisplayRect).toHaveBeenLastCalledWith(0, 0, 1920, 1080);
    p.setRect({ x: NaN, y: 0, width: 100, height: 100 });
    expect(setDisplayRect).toHaveBeenCalledTimes(1);
    setDisplayRect.mockImplementation(() => {
      throw Error("native bounds");
    });
    expect(() =>
      p.setRect({ x: 10, y: 20, width: 200, height: 100 }),
    ).not.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});
