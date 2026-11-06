import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
interface Pair {
  device: string;
  token: string;
  code: string;
  expires: number;
  claim?: string;
  session?: string;
  approved: boolean;
}
export class PairingBroker {
  private pairs = new Map<string, Pair>();
  private sessions = new Map<string, { device: string; expires: number }>();
  constructor(private now = () => Date.now()) {}
  private cleanup() {
    for (const [k, p] of this.pairs)
      if (p.expires <= this.now()) this.pairs.delete(k);
    for (const [k, s] of this.sessions)
      if (s.expires <= this.now()) this.sessions.delete(k);
  }
  create(device: string) {
    this.cleanup();
    for (const [k, p] of this.pairs)
      if (p.device === device) this.pairs.delete(k);
    const token = randomBytes(32).toString("hex");
    const pair = {
      device,
      token,
      code: String(randomInt(1000, 10000)),
      expires: this.now() + 120000,
      approved: false,
    };
    this.pairs.set(token, pair);
    return this.public(pair);
  }
  private public(p: Pair) {
    return {
      token: p.token,
      device: p.device,
      code: p.code,
      expires: p.expires,
      status: p.approved ? "approved" : p.claim ? "claimed" : "waiting",
    };
  }
  list(device: string) {
    this.cleanup();
    return [...this.pairs.values()]
      .filter((p) => p.device === device)
      .map((p) => this.public(p));
  }
  claim(token: string) {
    this.cleanup();
    const p = this.pairs.get(token);
    if (!p || p.claim) throw Error("Pareamento expirado ou já solicitado");
    p.claim = randomBytes(32).toString("hex");
    return { ...this.public(p), claim: p.claim };
  }
  claimCode(device: string, code: string) {
    this.cleanup();
    const pair = [...this.pairs.values()].find(
      (p) => p.device === device && p.code === code,
    );
    if (!/^\d{4}$/.test(code) || !pair)
      throw Error("Código inválido ou expirado");
    return this.claim(pair.token);
  }
  status(token: string, claim: string) {
    this.cleanup();
    const p = this.pairs.get(token);
    if (
      !p?.claim ||
      claim.length !== p.claim.length ||
      !timingSafeEqual(Buffer.from(claim), Buffer.from(p.claim))
    )
      throw Error("Pareamento inválido");
    return { ...this.public(p), ...(p.approved ? { session: p.session } : {}) };
  }
  decide(device: string, token: string, approve: boolean) {
    this.cleanup();
    const p = this.pairs.get(token);
    if (!p || p.device !== device || !p.claim) throw Error("Pedido inválido");
    if (!approve) {
      this.pairs.delete(token);
      return;
    }
    if (p.approved) return;
    p.approved = true;
    p.session = randomBytes(32).toString("hex");
    this.sessions.set(p.session, { device, expires: this.now() + 2 * 3600000 });
  }
  authorized(device: string, header?: string) {
    this.cleanup();
    const session = this.sessions.get(header?.replace(/^Bearer /, "") || "");
    return session?.device === device;
  }
}
