import { create } from "zustand";
import type { Media, Settings } from "../models";
import { categoryKey } from "../models/catalog";
import { brazilianAgeRating } from "../models/ageRating";

export const useParentalAccess = create<{ unlocked: boolean; folders: string[] }>(() => ({ unlocked: false, folders: [] }));
export function parentalFolder(item: Pick<Media, "sourceId" | "kind" | "category" | "categoryId" | "categoryKey">) {
  return item.categoryKey || categoryKey(item.sourceId, item.kind, item.categoryId || item.category);
}
export function contentLocked(item: Media, settings: Settings, access: { unlocked: boolean; folders: string[] }) {
  if (!settings.parentalPin || settings.parentalEnabled === false || access.unlocked) return false;
  const key = parentalFolder(item);
  const configured = settings.parentalFolders !== undefined && (item.kind === "movie" || item.kind === "series");
  if (access.folders.includes(key)) return false;
  // Conteúdo 18 fica bloqueado mesmo fora das pastas escolhidas.
  return adultRating(item) || (configured ? settings.parentalFolders!.includes(key) : restrictedContent(item));
}
/** Classificação 18 vinda da lista ou do TMDB, em qualquer formato (18, A18, R18, NC-17, TV-MA). */
export function adultRating(item: Pick<Media, "ageRating" | "tmdb">) {
  return brazilianAgeRating(item.ageRating) === "18" || brazilianAgeRating(item.tmdb?.ageRating) === "18";
}
export function restrictedContent(item: Pick<Media, "category" | "title" | "ageRating" | "tmdb">) {
  const label = (item.category + " " + item.title).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /(?:^|[^a-z0-9])(?:adultos?|adult|xxx|porno|porn|18\+|\+18)(?:$|[^a-z0-9])/i.test(label) ||
    adultRating(item);
}
export async function encodeParentalPin(pin: string, salt: string = crypto.randomUUID()) {
  if (!/^\d{4}$/.test(pin)) throw Error("Digite um PIN de quatro números.");
  const bytes = new TextEncoder().encode(salt + ":" + pin);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return salt + ":" + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
// Guardado no aparelho: fechar e reabrir o app não zera as tentativas.
const ATTEMPTS_KEY = "top-player:parental-attempts";
function attempts(): { failures: number; retryAt: number } {
  try {
    const value = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || "{}");
    return { failures: Number(value.failures) || 0, retryAt: Number(value.retryAt) || 0 };
  } catch {
    return { failures: 0, retryAt: 0 };
  }
}
function saveAttempts(value: { failures: number; retryAt: number }) {
  try {
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(value));
  } catch {}
}
export async function verifyParentalPin(pin: string, stored: string) {
  const state = attempts();
  if (Date.now() < state.retryAt) {
    const minutes = Math.ceil((state.retryAt - Date.now()) / 60000);
    throw Error(`Aguarde ${minutes} minuto${minutes > 1 ? "s" : ""} antes de tentar novamente.`);
  }
  const salt = stored.split(":")[0];
  if (await encodeParentalPin(pin, salt) !== stored) {
    const failures = state.failures + 1;
    // A cada 5 erros a espera dobra: 1, 2, 4… até 60 minutos.
    const lockouts = Math.floor(failures / 5);
    saveAttempts({
      failures,
      retryAt: failures % 5 === 0 ? Date.now() + Math.min(60, 2 ** (lockouts - 1)) * 60000 : 0,
    });
    throw Error("PIN incorreto.");
  }
  saveAttempts({ failures: 0, retryAt: 0 });
}
