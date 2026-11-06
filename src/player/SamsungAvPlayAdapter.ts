import type { PlayerAdapter, PlayerOptions } from "./PlayerAdapter";
export function avplay() {
  return (window as any).webapis?.avplay;
}
export class SamsungAvPlayAdapter implements PlayerAdapter {
  private api = avplay();
  private disposed = false;
  private generation = 0;
  private trackSignature = "";
  private lastTracks = 0;
  private rect = { x: 0, y: 0, width: 1920, height: 1080 };
  constructor(private options: PlayerOptions) {}
  async open(url: string, position = 0) {
    this.disposed = false;
    const generation = ++this.generation;
    const active = () => !this.disposed && generation === this.generation;
    const discover = () => {
      if (!active()) return;
      const rows = this.tracks();
      const signature = JSON.stringify(rows);
      if (signature !== this.trackSignature) {
        this.trackSignature = signature;
        this.options.onTracks?.(rows);
      }
    };
    this.api.open(url);
    this.setRect(this.rect);
    this.api.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
    this.api.setListener({
      onbufferingstart: () => {
        if (active()) this.options.onStatus("Bufferizando…");
      },
      onbufferingprogress: (p: number) => {
        if (active()) this.options.onStatus(`Buffer ${p}%`);
      },
      onbufferingcomplete: () => {
        if (active()) {
          this.options.onStatus("Reproduzindo");
          discover();
        }
      },
      oncurrentplaytime: (ms: number) => {
        if (!active()) return;
        this.options.onTime?.(ms);
        if (Date.now() - this.lastTracks > 2000) {
          this.lastTracks = Date.now();
          discover();
        }
      },
      onerror: (reason: string) => {
        if (active()) this.options.onError(reason);
      },
      onsubtitlechange: (duration: string, text: string) =>
        active() && this.options.onSubtitle?.(text, Number(duration) || 3000),
      onstreamcompleted: () => {
        if (!active()) return;
        this.stop();
        this.options.onEnd();
      },
    });
    if (this.api.getState() === "IDLE") {
      for (const [key, value] of [
        ["PLAYER_BUFFER_FOR_PLAY", this.options.initialBuffer],
        ["PLAYER_BUFFER_FOR_RESUME", this.options.resumeBuffer],
      ] as const)
        if (value >= 5 && value <= 30)
          try {
            this.api.setBufferingParam(
              key,
              "PLAYER_BUFFER_SIZE_IN_SECOND",
              value,
            );
          } catch {
            this.options.onStatus(
              "Buffer personalizado indisponível neste stream",
            );
          }
    }
    await new Promise<void>((resolve, reject) =>
      this.api.prepareAsync(
        () => {
          if (!active()) return reject(Error("Cancelado"));
          if (position && !this.options.live) this.api.seekTo(position);
          if (this.options.onSubtitle)
            try {
              this.api.setSilentSubtitle(true);
            } catch {}
          this.api.play();
          resolve();
        },
        () => reject(Error("Stream indisponível ou formato não suportado")),
      ),
    );
  }
  play() {
    if (this.api.getState() === "PAUSED") this.api.play();
  }
  pause() {
    if (this.api.getState() === "PLAYING") this.api.pause();
  }
  stop() {
    if (["READY", "PLAYING", "PAUSED"].includes(this.api.getState()))
      this.api.stop();
  }
  seek(ms: number) {
    if (
      !this.options.live &&
      ["PLAYING", "PAUSED"].includes(this.api.getState())
    )
      this.api.seekTo(Math.max(0, Math.min(ms, this.duration())));
  }
  position() {
    try {
      return this.api.getCurrentTime();
    } catch {
      return 0;
    }
  }
  duration() {
    try {
      return this.api.getDuration();
    } catch {
      return 0;
    }
  }
  tracks() {
    try {
      const rows = this.api.getTotalTrackInfo();
      if (!this.api.getCurrentStreamInfo) return rows;
      let current: any[] = [];
      try {
        current = this.api.getCurrentStreamInfo() || [];
      } catch {}
      return rows.map((t: any) => {
        const selected = current.find(
          (c: any) => c.type === t.type && c.index === t.index,
        );
        const parse = (v: any) => {
          try {
            return typeof v === "string" ? JSON.parse(v) : v || {};
          } catch {
            return {};
          }
        };
        const extra = {
          ...parse(selected?.extra_info),
          ...Object.fromEntries(
            Object.entries(parse(t.extra_info)).filter(
              ([, v]) => v !== "" && v !== null && v !== undefined,
            ),
          ),
        };
        return {
          ...t,
          language: t.language || selected?.language,
          extra_info: Object.keys(extra).length ? extra : t.extra_info,
          active: !!selected,
        };
      });
    } catch {
      return [];
    }
  }
  selectTrack(type: string, index: number) {
    this.api.setSelectTrack(type, index);
  }
  subtitle(show: boolean) {
    this.api.setSilentSubtitle(this.options.onSubtitle ? true : !show);
    if (!show) this.options.onSubtitle?.("", 0);
  }
  setRect(rect: { x: number; y: number; width: number; height: number }) {
    this.rect = rect;
    if (this.api.getState() !== "NONE")
      this.api.setDisplayRect(rect.x, rect.y, rect.width, rect.height);
  }
  subtitleDelay(ms: number) {
    this.api.setSubtitlePosition(ms);
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    try {
      this.stop();
      this.api.close();
    } catch {}
  }
}
