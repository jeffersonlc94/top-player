import type { PlayerAdapter, PlayerOptions } from "./PlayerAdapter";
export class Html5VideoAdapter implements PlayerAdapter {
  private selected = 0;
  private enabled = true;
  private cueHandlers: (() => void)[] = [];
  constructor(
    private video: HTMLVideoElement,
    private options: PlayerOptions,
  ) {
    video.textTracks.onaddtrack = () => this.bindSubtitles();
    video.onwaiting = () => options.onStatus("Bufferizando…");
    video.onplaying = () => options.onStatus("Reproduzindo");
    video.onerror = () =>
      options.onError(
        video.error?.code === 4
          ? "FORMAT"
          : video.error?.code === 2
            ? "NETWORK"
            : "STREAM",
      );
    video.onended = options.onEnd;
  }
  async open(url: string, position = 0) {
    this.video.src = url;
    this.video.onloadedmetadata = () => {
      this.bindSubtitles();
      if (position && !this.options.live)
        this.video.currentTime = position / 1000;
    };
    await this.video.play();
  }
  play() {
    void this.video.play().catch(this.options.onError);
  }
  pause() {
    this.video.pause();
  }
  stop() {
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
  }
  seek(ms: number) {
    if (!this.options.live && Number.isFinite(this.video.duration))
      this.video.currentTime = Math.max(
        0,
        Math.min(ms / 1000, this.video.duration),
      );
  }
  position() {
    return this.video.currentTime * 1000;
  }
  duration() {
    return Number.isFinite(this.video.duration)
      ? this.video.duration * 1000
      : 0;
  }
  tracks() {
    const audio = Array.from((this.video as any).audioTracks || []) as any[];
    return [
      ...audio.map((t, i) => ({
        type: "AUDIO",
        index: i,
        language: t.language,
        label: t.label,
        active: !!t.enabled,
      })),
      ...Array.from(this.video.textTracks).map((t, i) => ({
        type: "TEXT",
        index: i,
        language: t.language,
        label: t.label,
        active: t.mode === "showing" || (this.enabled && this.selected === i),
      })),
    ];
  }
  private bindSubtitles() {
    this.cueHandlers.forEach((f) => f());
    this.cueHandlers = [];
    Array.from(this.video.textTracks).forEach((track, index) => {
      const changed = () => {
        if (index === this.selected && this.enabled)
          this.options.onSubtitle?.(
            Array.from(track.activeCues || [])
              .map((c) => (c as VTTCue).text || "")
              .join("\n"),
            5000,
          );
      };
      track.addEventListener("cuechange", changed);
      this.cueHandlers.push(() =>
        track.removeEventListener("cuechange", changed),
      );
    });
    this.subtitle(this.enabled);
  }
  selectTrack(type: string, index: number) {
    if (type === "AUDIO") {
      Array.from((this.video as any).audioTracks || []).forEach(
        (t: any, i) => (t.enabled = i === index),
      );
      return;
    }
    if (type === "TEXT") {
      this.selected = index;
      this.subtitle(true);
    }
  }
  subtitle(show: boolean) {
    this.enabled = show;
    Array.from(this.video.textTracks).forEach(
      (t, i) =>
        (t.mode =
          show && i === this.selected
            ? this.options.onSubtitle
              ? "hidden"
              : "showing"
            : "disabled"),
    );
    if (!show) this.options.onSubtitle?.("", 0);
  }
  dispose() {
    this.cueHandlers.forEach((f) => f());
    this.video.textTracks.onaddtrack = null;
    this.stop();
    this.video.onwaiting =
      this.video.onplaying =
      this.video.onerror =
      this.video.onended =
      this.video.onloadedmetadata =
        null;
  }
}
