import { db } from "../database/db";
import type { Source } from "../models";
import { validUrl } from "../security/urls";
export function validateProvisionedSource(value: unknown): Source {
  const input = value as Partial<Source> | null;
  if (
    !input ||
    typeof input.id !== "string" ||
    !input.id ||
    typeof input.name !== "string" ||
    !input.name ||
    input.type !== "m3u" ||
    typeof input.url !== "string" ||
    typeof input.epg !== "string" ||
    (input.allowHttp !== true && input.allowHttp !== false)
  )
    throw Error("Configuração de fonte inválida");
  validUrl(input.url, input.allowHttp);
  if (input.epg) validUrl(input.epg, input.allowHttp);
  if (
    (input.username !== undefined && typeof input.username !== "string") ||
    (input.password !== undefined && typeof input.password !== "string")
  )
    throw Error("Credenciais inválidas");
  return {
    id: input.id,
    name: input.name,
    type: "m3u",
    url: input.url,
    username: input.username,
    password: input.password,
    epg: input.epg,
    allowHttp: input.allowHttp,
    enabled: true,
    kind: "live",
    interval: 24,
  };
}
export async function provisioningReceipt(
  endpoint: string,
  status: Record<string, string | number>,
) {
  try {
    await fetch(new URL("receipt", endpoint), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(status),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* Receipt does not affect saved configuration. */
  }
}
export async function receiveProvisioning(
  endpoint = import.meta.env.VITE_SETUP_URL,
): Promise<Source | undefined> {
  if (!endpoint || localStorage.getItem("top-player:provisioned") === endpoint)
    return;
  try {
    if (await db.sources.count()) {
      localStorage.setItem("top-player:provisioned", endpoint);
      return;
    }
    const response = await fetch(endpoint, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return;
    const source = validateProvisionedSource((await response.json()).source);
    await db.sources.put(source);
    localStorage.setItem("top-player:provisioned", endpoint);
    await provisioningReceipt(endpoint, { phase: "saved" });
    return source;
  } catch {
    return;
  }
}
