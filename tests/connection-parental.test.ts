import { afterEach, describe, expect, it, vi } from "vitest";
import { testConnection } from "../src/providers/testConnection";
import { contentLocked, encodeParentalPin, parentalFolder, restrictedContent, verifyParentalPin } from "../src/security/parental";
import { defaults, type Media } from "../src/models";
import type { Source } from "../src/models";
const source: Source = {
  id: "test", name: "Teste", type: "m3u", url: "https://provider.example/list.m3u",
  enabled: true, allowHttp: false, interval: 24, kind: "live",
};
afterEach(() => vi.unstubAllGlobals());
describe("teste de conexão", () => {
  it("consulta somente a autorização Xtream", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ user_info: { auth: 1, status: "Active" } })));
    vi.stubGlobal("fetch", fetch);
    await expect(testConnection({ ...source, type: "xtream", username: "u", password: "p" })).resolves.toContain("autorizada");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.has("action")).toBe(false);
  });
  it("recusa conta não autorizada", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"user_info":{"auth":0}}')));
    await expect(testConnection({ ...source, type: "xtream", username: "u", password: "p" })).rejects.toThrow("recusados");
  });
  it("valida o início de uma lista sem importar o catálogo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("#EXTM3U\n#EXTINF:-1,Canal\nhttps://provider.example/live.ts\n")));
    await expect(testConnection(source)).resolves.toContain("M3U");
  });
  it("recusa HTML retornado com sucesso HTTP", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Login</html>")));
    await expect(testConnection(source)).rejects.toThrow("não retornou uma lista");
  });
  it("mantém a autorização explícita para HTTP", async () => {
    await expect(testConnection({ ...source, url: "http://provider.example/list" })).rejects.toThrow("HTTP");
  });
});
describe("controle dos pais", () => {
  it("respeita pastas marcadas e desmarcadas por lista e tipo", () => {
    const item: Media = { id: "one", sourceId: "a", externalId: "1", title: "Teste",
      kind: "movie", category: "Adultos", added: 0 };
    const settings = { ...defaults, parentalPin: "saved", parentalFolders: [parentalFolder(item)] };
    const access = { unlocked: false, folders: [] };
    expect(contentLocked(item, settings, access)).toBe(true);
    expect(contentLocked({ ...item, kind: "series" }, settings, access)).toBe(false);
    expect(contentLocked({ ...item, sourceId: "b" }, settings, access)).toBe(false);
    expect(contentLocked(item, { ...settings, parentalFolders: [] }, access)).toBe(false);
    expect(contentLocked(item, { ...settings, parentalEnabled: false }, access)).toBe(false);
  });
  it("reconhece categorias adultas e classificação sem bloquear números de temporadas", () => {
    expect(restrictedContent({ category: "ADULTOS", title: "Canal" })).toBe(true);
    expect(restrictedContent({ category: "Filmes", title: "Teste", ageRating: "18" })).toBe(true);
    expect(restrictedContent({ category: "Drama", title: "Temporada 18" })).toBe(false);
  });
  it("salva somente o hash com salt e exige o PIN correto", async () => {
    const stored = await encodeParentalPin("1234");
    expect(stored).not.toContain("1234");
    await expect(verifyParentalPin("0000", stored)).rejects.toThrow("incorreto");
    await expect(verifyParentalPin("1234", stored)).resolves.toBeUndefined();
  });
});
