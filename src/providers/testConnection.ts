import type { Source } from "../models";
import { validUrl, request, withRequestTimeout } from "../security/urls";
import { xtream } from "./XtreamProvider";
import { responseLines } from "./importing";

export async function testConnection(source: Source, signal?: AbortSignal) {
  const url = validUrl(source.url.trim(), source.allowHttp);
  return withRequestTimeout(async (signal) => {
    if (source.type === "xtream") {
      if (!source.username?.trim() || !source.password)
        throw Error("Preencha usuário e senha.");
      const result = await xtream(source, "", {}, signal);
      if (![1, "1", true].includes(result.user_info?.auth))
        throw Error("Usuário ou senha recusados pelo provedor.");
      if (result.user_info.status && result.user_info.status !== "Active")
        throw Error("A conta está " + result.user_info.status + ".");
      return "Conexão confirmada. Conta autorizada pelo provedor.";
    }
    if (source.username) url.searchParams.set("username", source.username);
    if (source.password) url.searchParams.set("password", source.password);
    const response = await request(url.href, signal);
    if (source.type === "direct") {
      await response.body?.cancel();
      return "O servidor respondeu ao link de reprodução.";
    }
    let header = false;
    let lines = 0;
    for await (const line of responseLines(response, signal)) {
      const value = line.trim().replace(/^\uFEFF/, "");
      if (!value) continue;
      if (!header) {
        if (!value.startsWith("#EXTM3U")) throw Error("O endereço não retornou uma lista M3U.");
        header = true;
      } else if (!value.startsWith("#")) {
        validUrl(new URL(value, url).href, source.allowHttp);
        return "Conexão confirmada. Lista M3U com conteúdo disponível.";
      }
      if (++lines > 2000) break;
    }
    throw Error("A lista não apresentou links de reprodução válidos.");
  }, signal, 10000);
}
