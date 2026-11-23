import type { PlayerAdapter, PlayerOptions, VideoAspect } from "./PlayerAdapter";
import { aspectRect } from "./PlayerAdapter";
import { trackLanguage } from "./tracks";
export function avplay() {
  return (window as any).webapis?.avplay;
}
export class SamsungAvPlayAdapter implements PlayerAdapter {
  private api = avplay();
  private disposed = false;
  private generation = 0;
  private trackSignature = "";
  private lastTracks = 0;
  private seekCancel?: () => void;
  private rect = { x: 0, y: 0, width: 1920, height: 1080 };
  private aspect: VideoAspect = "original";
  private displayMode?: string;
  private displayRect?: string;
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
    this.displayMode = undefined;
    this.displayRect = undefined;
    this.setRect(this.rect);
    this.setAspect(this.options.live ? "letterbox" : "original");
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
          try {
            this.applyAspect(this.aspect, true);
          } catch {
            this.options.onStatus("Proporção indisponível neste formato");
          }
          resolve();
        },
        () => reject(Error("Stream indisponível ou formato não suportado")),
      ),
    );
  }
  play() {
    if (this.api.getState() === "PAUSED") this.api.play();
  }
  setAspect(aspect: VideoAspect) {
    this.applyAspect(aspect);
    this.aspect = aspect;
  }
  private applyAspect(aspect = this.aspect, force = false) {
    const mode = {
      original: "PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO",
      fill: "PLAYER_DISPLAY_MODE_FULL_SCREEN",
      fourThree: "PLAYER_DISPLAY_MODE_FULL_SCREEN",
      letterbox: this.options.live ? "PLAYER_DISPLAY_MODE_LETTER_BOX" : "PLAYER_DISPLAY_MODE_FULL_SCREEN",
    }[aspect];
    if (force || mode !== this.displayMode) {
      this.api.setDisplayMethod(mode);
      this.displayMode = mode;
      // A changed display method can reset the native video window.
      this.displayRect = undefined;
    }
    this.applyRect(aspect);
  }
  private applyRect(aspect = this.aspect) {
    const { x, y, width, height } = aspectRect(this.rect, this.options.live ? "original" : aspect);
    const key = `${x},${y},${width},${height}`;
    if (key === this.displayRect) return;
    this.api.setDisplayRect(x, y, width, height);
    this.displayRect = key;
  }
  pause() {
    if (this.api.getState() === "PLAYING") this.api.pause();
  }
  stop() {
    if (["READY", "PLAYING", "PAUSED"].includes(this.api.getState()))
      this.api.stop();
  }
  seek(ms: number): Promise<void> {
    if (
      this.options.live ||
      !["PLAYING", "PAUSED"].includes(this.api.getState()) ||
      !this.duration()
    )
      return Promise.reject(Error("Busca indisponível"));
    if (this.seekCancel) return Promise.reject(Error("Busca em andamento"));
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.seekCancel = undefined;
        error ? reject(Error("Falha na busca")) : resolve();
      };
      const timer = setTimeout(() => finish(true), 10000);
      this.seekCancel = () => finish(true);
      try {
        this.api.seekTo(
          Math.max(0, Math.min(ms, this.duration())),
          () => finish(),
          () => finish(true),
        );
      } catch (error) {
        finish(error);
      }
    });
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
          (c: any) =>
            String(c.type).toUpperCase() === String(t.type).toUpperCase() &&
            Number(c.index) === Number(t.index),
        );
        const parse = (v: any) => {
          try {
            return typeof v === "string" ? JSON.parse(v) : v || {};
          } catch {
            return {};
          }
        };
        const activeFields = parse(selected?.extra_info);
        const listedFields = parse(t.extra_info);
        const fields = (info: Record<string, unknown>) =>
          Object.fromEntries(Object.entries(info).map(([key, value]) => [key.toLowerCase(), value]));
        const listedLanguage = trackLanguage(t, fields(listedFields));
        const activeLanguage = selected && trackLanguage(selected, fields(activeFields));
        const extra = {
          ...activeFields,
          ...Object.fromEntries(
            Object.entries(listedFields).filter(
              ([, v]) => v !== "" && v !== null && v !== undefined,
            ),
          ),
        };
        return {
          ...t,
          language: listedLanguage || activeLanguage || t.language,
          extra_info: Object.keys(extra).length ? extra : t.extra_info,
          active: !!selected,
        };
      });
    } catch {
      return [];
    }
  }
  selectTrack(type: string, index: number) {
    const restorePause = type === "AUDIO" && this.api.getState() === "PAUSED";
    if (restorePause) this.api.play();
    try {
      this.api.setSelectTrack(type, index);
    } finally {
      if (restorePause) this.api.pause();
    }
  }
  subtitle(show: boolean) {
    // Do not force silent mode just because a DOM renderer is registered.
    // On the DU7700 (Tizen 9) silent=true also suppresses embedded MKV cues.
    // Engines that render natively send no cue events; engines that deliver
    // text still use onSubtitle and the app's accessible styled overlay.
    this.api.setSilentSubtitle(!show);
    if (!show) this.options.onSubtitle?.("", 0);
  }
  setRect(rect: { x: number; y: number; width: number; height: number }) {
    if (!Object.values(rect).every(Number.isFinite)) return;
    const x = Math.max(0, Math.min(1919, Math.round(rect.x))),
      y = Math.max(0, Math.min(1079, Math.round(rect.y))),
      width = Math.min(1920 - x, Math.round(rect.width)),
      height = Math.min(1080 - y, Math.round(rect.height));
    if (width < 1 || height < 1) return;
    this.rect = { x, y, width, height };
    try {
      if (this.api.getState() !== "NONE") {
        this.applyRect();
      }
    } catch {
      /* A transient layout change must never destroy playback or the UI. */
    }
  }
  subtitleDelay(ms: number) {
    this.api.setSubtitlePosition(ms);
  }
  dispose() {
    this.seekCancel?.();
    this.disposed = true;
    this.generation++;
    try {
      this.stop();
      this.api.close();
    } catch {}
  }
}
