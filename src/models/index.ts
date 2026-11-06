export type Kind = "live" | "movie" | "series";
export interface Media {
  id: string;
  sourceId: string;
  externalId: string;
  title: string;
  kind: Kind;
  category: string;
  url?: string;
  image?: string;
  description?: string;
  year?: string;
  duration?: number;
  tvgId?: string;
  series?: string;
  season?: number;
  episode?: number;
  added: number;
  favorite?: boolean;
  customized?: boolean;
  position?: number;
  watched?: boolean;
  lastWatched?: number;
}
export interface Source {
  id: string;
  name: string;
  type: "m3u" | "xtream" | "direct";
  url: string;
  username?: string;
  password?: string;
  epg?: string;
  enabled: boolean;
  kind: Kind;
  allowHttp: boolean;
  interval: number;
  updated?: number;
  gateway?: boolean;
  image?: string;
  description?: string;
  category?: string;
}
export interface Programme {
  id: string;
  sourceId: string;
  channel: string;
  title: string;
  start: number;
  end: number;
  description?: string;
}
export interface Settings {
  initialBuffer: number;
  resumeBuffer: number;
  retry: boolean;
  player: "auto" | "html5";
  accent: string;
  gatewayUrl: string;
  gatewayToken: string;
  gatewayEnabled: boolean;
  cacheMB: number;
  lastSection: string;
  restoreSection: boolean;
}
export const defaults: Settings = {
  initialBuffer: 0,
  resumeBuffer: 10,
  retry: true,
  player: "auto",
  accent: "#68ef9b",
  gatewayUrl: "",
  gatewayToken: "",
  gatewayEnabled: false,
  cacheMB: 80,
  lastSection: "Início",
  restoreSection: false,
};
