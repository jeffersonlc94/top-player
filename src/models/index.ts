export type Kind = "live" | "movie" | "series" | "unknown";
export interface CategoryDefinition {
  id: string;
  key: string;
  kind: Kind;
  name: string;
}
export interface ImportReport {
  version: number;
  protocol: Source["type"];
  input: number;
  invalid: number;
  duplicates: number;
  counts: Record<Kind | "episodes", number>;
  categories: Record<Kind, number>;
  unknown: { title: string; reason: string }[];
  warnings: string[];
  stored?: Record<Kind | "episodes", number>;
  checkedAt?: number;
}
export interface Media {
  id: string;
  sourceId: string;
  externalId: string;
  providerId?: string;
  title: string;
  kind: Kind;
  category: string;
  categoryId?: string;
  categoryKey?: string;
  seriesId?: string;
  classification?: string;
  classificationVersion?: number;
  catalogRevision?: number;
  classificationMeta?: Record<string, string>;
  url?: string;
  image?: string;
  description?: string;
  year?: string;
  duration?: number;
  tvgId?: string;
  metadataChecked?: number;
  artworkChecked?: number;
  tmdb?: Pick<Media, "image" | "banner" | "description" | "year" | "genre" | "cast" | "director" | "rating" | "ageRating"> & { id?: number; ageRatingVersion?: number };
  metadataSource?: "provider" | "tmdb";
  trailer?: string;
  series?: string;
  season?: number;
  episode?: number;
  added: number;
  favorite?: boolean;
  customized?: boolean;
  banner?: string;
  genre?: string;
  ageRating?: string;
  /** Id do TMDB informado pela própria lista (Xtream `tmdb_id`). */
  providerTmdbId?: number;
  cast?: string[];
  director?: string;
  rating?: number;
  variants?: Partial<Record<Exclude<StreamFormat, "auto">, string>>;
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
  expiresAt?: number | null;
  expirationCheckedAt?: number;
  updated?: number;
  classificationVersion?: number;
  catalogRevision?: number;
  categories?: CategoryDefinition[];
  /** Formato dos blocos do catálogo (2 = episódios separados). */
  catalogLayout?: number;
  importReport?: ImportReport;
  epgUpdated?: number;
  gateway?: boolean;
  image?: string;
  description?: string;
  category?: string;
}
export interface Programme {
  id: string;
  sourceId: string;
  channel: string;
  channelNames?: string[];
  title: string;
  start: number;
  end: number;
  description?: string;
  genre?: string;
}
export type StreamFormat = "auto" | "ts" | "hls" | "mp4" | "dash";
export interface SubtitleStyle {
  enabled: boolean;
  color: string;
  size: number;
  font: "Arial" | "Verdana" | "Georgia" | "monospace";
  bold: boolean;
  background: string;
  opacity: number;
  outline: boolean;
  shadow: boolean;
  position: "bottom" | "middle" | "top";
}
export const subtitleDefaults: SubtitleStyle = {
  enabled: true,
  color: "#ffffff",
  size: 44,
  font: "Arial",
  bold: true,
  background: "#000000",
  opacity: 0.55,
  outline: true,
  shadow: true,
  position: "bottom",
};
export interface Settings {
  parentalPin?: string;
  parentalEnabled?: boolean;
  parentalFolders?: string[];
  probeLanguages: boolean;
  homeHighlightsSeconds: number;
  audioLanguage: string;
  subtitleLanguage: string;
  epgShift: number;
  visualVersion: number;
  theme: "black" | "graphite";
  streamFormat: StreamFormat;
  subtitles: SubtitleStyle;
  autoNext: boolean;
  tvNetworkEnabled: boolean;
  managerUrl: string;
  managerRevision: number;
  tmdbEnabled: boolean;
  tmdbLibrarySync: boolean;
  tmdbToken: string;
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
  showClock: boolean;
  clockFormat: "24h" | "12h";
}
export const defaults: Settings = {
  homeHighlightsSeconds: 30,
  probeLanguages: true,
  audioLanguage: "",
  subtitleLanguage: "",
  epgShift: 0,
  visualVersion: 2,
  theme: "black",
  streamFormat: "auto",
  subtitles: subtitleDefaults,
  autoNext: true,
  tvNetworkEnabled: false,
  managerUrl: "",
  managerRevision: 0,
  tmdbEnabled: false,
  tmdbLibrarySync: false,
  tmdbToken: "",
  initialBuffer: 0,
  resumeBuffer: 10,
  retry: true,
  player: "auto",
  accent: "#ef3340",
  gatewayUrl: "",
  gatewayToken: "",
  gatewayEnabled: false,
  cacheMB: 80,
  lastSection: "Início",
  restoreSection: false,
  showClock: true,
  clockFormat: "24h",
};
