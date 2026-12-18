import { beforeEach, describe, expect, it } from "vitest";
import { maskUrlPassword, restoreUrlPassword } from "../src/lan/secrets";
import { normalizeDeviceKey, formatDeviceKey } from "../src/services/device";
import { itemById, replaceItem } from "../src/app/itemIndex";
import { adultRating, encodeParentalPin, verifyParentalPin } from "../src/security/parental";
import type { Media } from "../src/models";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  } as Storage;
});

describe("senhas de lista no painel web", () => {
  const url = "http://host.example/get.php?username=ana&password=segredo&type=m3u";
  it("mascara a senha na URL", () => {
    expect(maskUrlPassword(url)).not.toContain("segredo");
    expect(maskUrlPassword("https://host.example/list.m3u")).toBe("https://host.example/list.m3u");
  });
  it("restaura a senha quando a URL volta mascarada", () => {
    expect(new URL(restoreUrlPassword(maskUrlPassword(url), url)).searchParams.get("password")).toBe("segredo");
    const changed = url.replace("segredo", "nova");
    expect(restoreUrlPassword(changed, url)).toBe(changed);
  });
});

describe("Device Key", () => {
  it("aceita hífen, espaços e minúsculas", () => {
    expect(normalizeDeviceKey(" abcd-2345 ")).toBe("ABCD2345");
    expect(normalizeDeviceKey(1234)).toBe("");
    expect(formatDeviceKey("ABCD2345")).toBe("ABCD-2345");
  });
});

describe("índice do catálogo", () => {
  const items = [{ id: "a" }, { id: "b" }] as Media[];
  it("encontra por id e acompanha substituições", () => {
    expect(itemById(items, "b")).toBe(items[1]);
    const next = { id: "b", favorite: true } as Media;
    const updated = replaceItem(items, next);
    expect(itemById(updated, "b")).toBe(next);
    expect(itemById(items, "b")).toBe(items[1]);
  });
});

describe("controle dos pais", () => {
  it("reconhece classificação 18 da lista ou do TMDB", () => {
    expect(adultRating({ ageRating: "NC-17" })).toBe(true);
    expect(adultRating({ ageRating: "", tmdb: { ageRating: "18" } })).toBe(true);
    expect(adultRating({ ageRating: "R" })).toBe(false);
  });
  it("mantém o bloqueio de tentativas salvo no aparelho", async () => {
    const stored = await encodeParentalPin("1234");
    for (let i = 0; i < 5; i++) await expect(verifyParentalPin("0000", stored)).rejects.toThrow("PIN incorreto");
    await expect(verifyParentalPin("1234", stored)).rejects.toThrow(/Aguarde/);
    expect(JSON.parse(store.get("top-player:parental-attempts")!).failures).toBe(5);
  });
});
