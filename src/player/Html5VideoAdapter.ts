import type { PlayerAdapter, PlayerOptions } from "./PlayerAdapter";
export class Html5VideoAdapter implements PlayerAdapter {
  constructor(
    private video: HTMLVideoElement,
    private options: PlayerOptions,
  ) {
    video.onwaiting = () => options.onStatus("Bufferizando…");
    video.onplaying = () => options.onStatus("Reproduzindo");
    video.onerror = () => options.onError();
    video.onended = options.onEnd;
  }
  async open(url: string, position = 0) {
    this.video.src = url;
    this.video.onloadedmetadata = () => {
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
    return Array.from(this.video.textTracks).map((t, i) => ({
      type: "TEXT",
      index: i,
      language: t.language,
    }));
  }
  selectTrack(type: string, index: number) {
    if (type === "TEXT")
      Array.from(this.video.textTracks).forEach(
        (t, i) => (t.mode = i === index ? "showing" : "disabled"),
      );
  }
  subtitle(show: boolean) {
    Array.from(this.video.textTracks).forEach(
      (t) => (t.mode = show ? "showing" : "disabled"),
    );
  }
  dispose() {
    this.stop();
    this.video.onwaiting =
      this.video.onplaying =
      this.video.onerror =
      this.video.onended =
      this.video.onloadedmetadata =
        null;
  }
}
