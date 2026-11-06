import { test, expect, vi } from "vitest";
import { TvPairing } from "../src/lan/pairing";
test("QR da TV é de uso único e não autoriza antes da confirmação", () => {
  const broker = new TvPairing(),
    invite = broker.create(),
    claim = broker.claim(invite.token);
  expect(claim.code).toMatch(/^\d{4}$/);
  expect(claim.session.length).toBe(48);
  expect(broker.authorized(claim.session)).toBe(false);
  expect(() => broker.claim(invite.token)).toThrow();
  broker.approve(claim.session, true);
  expect(broker.authorized(claim.session)).toBe(true);
  broker.clear();
  expect(broker.authorized(claim.session)).toBe(false);
});
test("convite, pedido e sessão expiram e recusa não libera acesso", () => {
  vi.useFakeTimers();
  try {
    const broker = new TvPairing(),
      old = broker.create();
    vi.advanceTimersByTime(120001);
    expect(() => broker.claim(old.token)).toThrow();
    const invite = broker.create(),
      claim = broker.claim(invite.token);
    broker.approve(claim.session, false);
    expect(broker.authorized(claim.session)).toBe(false);
    const second = broker.claim(broker.create().token);
    broker.approve(second.session, true);
    vi.advanceTimersByTime(1800001);
    expect(broker.authorized(second.session)).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
test("limita pedidos de pareamento pendentes sem permitir autenticação por código curto", () => {
  const broker = new TvPairing();
  for (let i = 0; i < 8; i++) broker.claim(broker.create().token);
  expect(() => broker.claim(broker.create().token)).toThrow();
  expect(broker.authorized("1234")).toBe(false);
});
