import type { Media } from "./index";
const QUALITY: Record<string, number> = { SD: 1, HD: 2, FHD: 3, UHD: 4, "4K": 4 };
const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
interface ChannelKey {
  name: string;
  rank: number;
}
const keys = new Map<string, ChannelKey>();
/** Separa "SPORTV 1 HD²" em nome ("SPORTV 1") e posição da variante (HD, segunda opção). */
export function channelKey(title: string): ChannelKey {
  const cached = keys.get(title);
  if (cached) return cached;
  let quality = 0,
    variant = 1,
    h265 = 0;
  // NFKC transforma "HD²" em "HD2", a outra grafia usada pelas listas.
  const words = title.normalize("NFKC").trim().split(/\s+/);
  const name = words
    .filter((word, index) => {
      if (!index) return true;
      const match = word.toUpperCase().match(/^(?:(SD|HD|FHD|UHD|4K)|(H\.?265|HEVC))([2-9])?$/);
      if (!match) return true;
      if (match[1]) quality = QUALITY[match[1]];
      else h265 = 1;
      if (match[3]) variant = Number(match[3]);
      return false;
    })
    .join(" ");
  const key = { name, rank: h265 * 100 + quality * 10 + variant };
  if (keys.size > 20000) keys.clear();
  keys.set(title, key);
  return key;
}
/** Agrupa as variantes de cada canal; empates mantêm a ordem da lista. */
export function sortChannels(items: Media[]): Media[] {
  return items
    .map((item) => ({ item, key: channelKey(item.title) }))
    .sort((a, b) => collator.compare(a.key.name, b.key.name) || a.key.rank - b.key.rank)
    .map(({ item }) => item);
}
