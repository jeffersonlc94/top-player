export type VideoAspect = "original" | "fill" | "letterbox";

export interface PlayerAdapter {
  open(url: string, position?: number): Promise<void>;
  play(): void;
  pause(): void;
  stop(): void;
  seek(ms: number): void | Promise<void>;
  position(): number;
  duration(): number;
  tracks(): any[];
  selectTrack(type: string, index: number): void;
  subtitle(show: boolean): void;
  subtitleDelay?(ms: number): void;
  setAspect?(aspect: VideoAspect): void;
  setRect?(rect: { x: number; y: number; width: number; height: number }): void;
  dispose(): void;
}
export interface PlayerOptions {
  initialBuffer: number;
  resumeBuffer: number;
  live: boolean;
  onStatus: (status: string) => void;
  onEnd: () => void;
  onError: (reason?: string) => void;
  onTracks?: (tracks: any[]) => void;
  onTime?: (position: number) => void;
  onSubtitle?: (text: string, duration: number) => void;
}
export const retryDelay = (attempt: number) =>
  Math.min(1000 * 2 ** attempt, 8000);
