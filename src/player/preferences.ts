import { db } from "../database/db";
import type { Media } from "../models";
export interface ItemPreferences {
  audioLanguage?: string;
  audioIndex?: number;
  subtitleLanguage?: string;
  subtitleIndex?: number;
  subtitleEnabled?: boolean;
  subtitleDelay?: number;
}
const key = (m: Media) =>
  JSON.stringify([m.sourceId, m.series ? "series" : "item", m.series || m.id]);
export async function itemPreferences(m: Media): Promise<ItemPreferences> {
  return (await db.playerPrefs.get(key(m)))?.value || {};
}
export async function saveItemPreferences(m: Media, value: ItemPreferences) {
  await db.playerPrefs.put({ id: key(m), value });
}
