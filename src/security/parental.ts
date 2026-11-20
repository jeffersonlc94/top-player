import { create } from "zustand";
import type { Media, Settings } from "../models";
import { categoryKey } from "../models/catalog";

export const useParentalAccess = create<{ unlocked: boolean; folders: string[] }>(() => ({ unlocked: false, folders: [] }));
export function parentalFolder(item: Pick<Media, "sourceId" | "kind" | "category" | "categoryId" | "categoryKey">) {
  return item.categoryKey || categoryKey(item.sourceId, item.kind, item.categoryId || item.category);
}
export function contentLocked(item: Media, settings: Settings, access: { unlocked: boolean; folders: string[] }) {
  if (!settings.parentalPin || settings.parentalEnabled === false || access.unlocked) return false;
  const key = parentalFolder(item);
  const configured = settings.parentalFolders !== undefined && (item.kind === "movie" || item.kind === "series");
  return !access.folders.includes(key) &&
    (configured ? settings.parentalFolders!.includes(key) : restrictedContent(item));
}
export function restrictedContent(item: Pick<Media, "category" | "title" | "ageRating">) {
  const label = (item.category + " " + item.title).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /(?:^|[^a-z0-9])(?:adultos?|adult|xxx|porno|porn|18\+|\+18)(?:$|[^a-z0-9])/i.test(label) ||
    /^(?:18|18\+|\+18|R18|TV-MA)$/i.test(item.ageRating?.trim() || "");
}
export async function encodeParentalPin(pin: string, salt: string = crypto.randomUUID()) {
  if (!/^\d{4}$/.test(pin)) throw Error("Digite um PIN de quatro números.");
  const bytes = new TextEncoder().encode(salt + ":" + pin);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return salt + ":" + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
let failures = 0;
let retryAt = 0;
export async function verifyParentalPin(pin: string, stored: string) {
  if (Date.now() < retryAt) throw Error("Aguarde um minuto antes de tentar novamente.");
  const salt = stored.split(":")[0];
  if (await encodeParentalPin(pin, salt) !== stored) {
    if (++failures >= 5) {
      retryAt = Date.now() + 60000;
      failures = 0;
    }
    throw Error("PIN incorreto.");
  }
  failures = 0;
}
