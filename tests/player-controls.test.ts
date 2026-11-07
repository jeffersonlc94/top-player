import { test, expect, vi } from "vitest";
import { boundedTime, scrubStep, clock } from "../src/components/Timeline";
import { normalizeTracks } from "../src/player/tracks";
import { SamsungAvPlayAdapter } from "../src/player/SamsungAvPlayAdapter";
test("linha do tempo limita destino e acelera sem alterar a velocidade do vídeo", () => {
  expect(boundedTime(-10, 100)).toBe(0);
  expect(boundedTime(200, 100)).toBe(100);
  expect(scrubStep(0)).toBe(10000);
  expect(scrubStep(1700)).toBe(30000);
  expect(scrubStep(3500)).toBe(120000);
  expect(clock(7199000)).toBe("01:59:59");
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
    webapis: { avplay: { getState: () => "PLAYING", setDisplayRect } },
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
