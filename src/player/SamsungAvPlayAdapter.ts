import type { PlayerAdapter, PlayerOptions } from "./PlayerAdapter";
export function avplay() {
  return (window as any).webapis?.avplay;
}
export class SamsungAvPlayAdapter implements PlayerAdapter {
  private api = avplay();
  private disposed = false;
  private rect = { x: 0, y: 0, width: 1920, height: 1080 };
  constructor(private options: PlayerOptions) {}
  async open(url: string, position = 0) {
    this.disposed = false;
    this.api.open(url);
    this.setRect(this.rect);
    this.api.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
    this.api.setListener({
      onbufferingstart: () => this.options.onStatus("Bufferizando…"),
      onbufferingprogress: (p: number) => this.options.onStatus(`Buffer ${p}%`),
      onbufferingcomplete: () => this.options.onStatus("Reproduzindo"),
      onerror: (reason: string) => this.options.onError(reason),
      onsubtitlechange: (duration: string, text: string) =>
        this.options.onSubtitle?.(text, Number(duration) || 3000),
      onstreamcompleted: () => {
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
          if (this.disposed) return reject(Error("Cancelado"));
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
      return this.api.getTotalTrackInfo();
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
  dispose() {
    this.disposed = true;
    try {
      this.stop();
      this.api.close();
    } catch {}
  }
}
