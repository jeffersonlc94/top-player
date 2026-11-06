import { isIP } from "node:net";
import { timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
export function authenticated(header: string | undefined, token: string) {
  const input = Buffer.from(header || ""),
    expected = Buffer.from("Bearer " + token);
  return (
    token.length >= 24 &&
    input.length === expected.length &&
    timingSafeEqual(input, expected)
  );
}
export function publicIP(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && [0, 168].includes(b)) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && [18, 19, 51].includes(b)) ||
      (a === 203 && b === 0)
    );
  }
  return false;
}
export async function destination(raw: string, allowed: Set<string>) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443") ||
    !allowed.has(u.hostname.toLowerCase())
  )
    throw Error("Destino não autorizado");
  const records = await lookup(u.hostname, { all: true });
  if (!records.length || records.some((r) => !publicIP(r.address)))
    throw Error("Destino bloqueado");
  return { url: u, address: records[0].address };
}
