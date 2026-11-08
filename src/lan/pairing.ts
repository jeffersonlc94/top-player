const random = () =>
  [...crypto.getRandomValues(new Uint8Array(24))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
export class TvPairing {
  invitation = "";
  expires = 0;
  sessions = new Map<
    string,
    { code: string; status: "pending" | "approved" | "denied"; expires: number }
  >();
  create() {
    this.invitation = random();
    this.expires = Date.now() + 120000;
    return { token: this.invitation, expires: this.expires };
  }
  claim(token: unknown, direct = false) {
    for (const [key, s] of this.sessions)
      if (s.expires < Date.now()) this.sessions.delete(key);
    if (
      (!direct && (!token || token !== this.invitation || Date.now() > this.expires)) ||
      this.sessions.size >= 8
    )
      throw Error("QR Code expirado ou já utilizado.");
    if (!direct) this.invitation = "";
    const session = random(),
      code = String(
        crypto.getRandomValues(new Uint32Array(1))[0] % 10000,
      ).padStart(4, "0");
    this.sessions.set(session, {
      code,
      status: "pending",
      expires: Date.now() + 120000,
    });
    return { session, code };
  }
  get(token: string) {
    const s = this.sessions.get(token);
    if (!s || s.expires < Date.now()) throw Error("Acesso expirado");
    return s;
  }
  approve(token: string, approve: boolean) {
    const s = this.get(token);
    s.status = approve ? "approved" : "denied";
    s.expires = Date.now() + (approve ? 1800000 : 1000);
  }
  authorized(token: string) {
    try {
      return this.get(token).status === "approved";
    } catch {
      return false;
    }
  }
  clear() {
    this.invitation = "";
    this.expires = 0;
    this.sessions.clear();
  }
}
