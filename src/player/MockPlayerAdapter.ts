import type { PlayerAdapter } from "./PlayerAdapter";
export class MockPlayerAdapter implements PlayerAdapter {
  value = 0;
  async open(_url: string, position = 0) {
    this.value = position;
  }
  play() {}
  pause() {}
  stop() {}
  seek(ms: number) {
    this.value = ms;
  }
  position() {
    return this.value;
  }
  duration() {
    return 600000;
  }
  tracks() {
    return [];
  }
  selectTrack() {}
  subtitle() {}
  dispose() {
    this.stop();
  }
}
