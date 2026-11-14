function isIP(value: string) {
  if (/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value))
    return value.split(".").every((part) => Number(part) <= 255) ? 4 : 0;
  if (/^[a-f0-9:.]+$/i.test(value) && value.includes(":")) {
    try {
      return new URL(`http://[${value}]/`).hostname ? 6 : 0;
    } catch {}
  }
  return 0;
}
export interface WireGuardSummary {
  name: string;
  addresses: string[];
  dns: string[];
  peers: { endpoint?: string; allowedIPs: string[]; publicKey: string }[];
  privateKey: string;
}
export function wireGuardProfile(
  raw: string,
  name = "WireGuard",
): WireGuardSummary {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).length > 65536)
    throw Error("Perfil inválido");
  let section = "";
  let privateKey = false;
  const result: WireGuardSummary = {
    name: name.slice(0, 100),
    addresses: [],
    dns: [],
    peers: [],
    privateKey: "••••••••",
  };
  const allowed: Record<string, string[]> = {
    Interface: [
      "PrivateKey",
      "Address",
      "DNS",
      "MTU",
      "ListenPort",
      "FwMark",
      "Table",
    ],
    Peer: [
      "PublicKey",
      "PresharedKey",
      "AllowedIPs",
      "Endpoint",
      "PersistentKeepalive",
    ],
  };
  const cidrs = (value: string) =>
    value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const [ip, prefix] = x.split("/");
        const bits = isIP(ip);
        if (
          !bits ||
          (prefix !== undefined &&
            (!/^\d+$/.test(prefix) || +prefix > (bits === 4 ? 32 : 128)))
        )
          throw Error("Endereço inválido");
        return x;
      });
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const heading = line.match(/^\[(Interface|Peer)\]$/);
    if (heading) {
      section = heading[1];
      if (section === "Peer")
        result.peers.push({ allowedIPs: [], publicKey: "" });
      continue;
    }
    const pair = line.match(/^([A-Za-z]+)\s*=\s*(.+)$/);
    if (!pair || !allowed[section]?.includes(pair[1]))
      throw Error("Diretiva não permitida no perfil WireGuard");
    const [, key, value] = pair;
    const peer = result.peers[result.peers.length - 1];
    if (["PrivateKey", "PublicKey", "PresharedKey"].includes(key)) {
      if (
        !/^[A-Za-z0-9+/]{43}=$/.test(value)
      )
        throw Error("Chave WireGuard inválida");
      if (key === "PrivateKey") privateKey = true;
      if (key === "PublicKey" && peer)
        peer.publicKey = value.slice(0, 6) + "…" + value.slice(-5);
    } else if (key === "Address") result.addresses = cidrs(value);
    else if (key === "DNS") {
      result.dns = value.split(",").map((x) => x.trim());
      if (result.dns.some((x) => !isIP(x) && !/^[a-zA-Z0-9.-]+$/.test(x)))
        throw Error("DNS inválido");
    } else if (key === "AllowedIPs" && peer) peer.allowedIPs = cidrs(value);
    else if (key === "Endpoint" && peer) {
      if (
        !/^(?:[a-zA-Z0-9.-]+|\[[0-9a-f:]+\]):\d{1,5}$/i.test(value) ||
        Number(value.slice(value.lastIndexOf(":") + 1)) > 65535
      )
        throw Error("Endpoint inválido");
      peer.endpoint = value;
    } else if (["MTU", "ListenPort", "PersistentKeepalive"].includes(key)) {
      if (!/^\d+$/.test(value) || +value > 65535)
        throw Error("Valor numérico inválido");
    } else if (key === "Table" && !/^(auto|off|\d+)$/.test(value))
      throw Error("Tabela inválida");
    else if (key === "FwMark" && !/^(0x[0-9a-f]+|\d+)$/i.test(value))
      throw Error("Marca inválida");
  }
  if (
    !privateKey ||
    !result.peers.length ||
    result.peers.some((p) => !p.publicKey || !p.allowedIPs.length)
  )
    throw Error("Perfil WireGuard incompleto");
  return result;
}
