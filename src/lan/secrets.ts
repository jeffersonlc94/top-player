const MASK = "********";
export function maskUrlPassword(raw: string) {
  try {
    const u = new URL(raw);
    if (!u.searchParams.get("password")) return raw;
    u.searchParams.set("password", MASK);
    return u.href;
  } catch {
    return raw;
  }
}
/** Devolve a senha original quando o painel reenviar a URL ainda mascarada. */
export function restoreUrlPassword(raw: string, previous: string) {
  try {
    const u = new URL(raw);
    if (u.searchParams.get("password") !== MASK) return raw;
    u.searchParams.set("password", new URL(previous).searchParams.get("password") || "");
    return u.href;
  } catch {
    return raw;
  }
}
