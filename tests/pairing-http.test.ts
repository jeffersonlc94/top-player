import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createManager } from "../manager/src/server";
import { defaults } from "../src/models";
test("pareamento HTTP exige aprovação autenticada da TV e retorna sessão para o dispositivo certo", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "top-pair-"));
  const enrollmentCode = "e".repeat(32);
  const server = await createManager({ directory, enrollmentCode });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + (server.address() as any).port,
    id = "11111111-1111-1111-1111-111111111111",
    key = "a".repeat(32);
  const call = (
    route: string,
    method = "GET",
    body?: unknown,
    token?: string,
  ) =>
    fetch(base + route, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    expect(
      (
        await call(
          "/api/register",
          "POST",
          { id, key, enrollmentCode, configuration: { sources: [], settings: defaults } },
          key,
        )
      ).status,
    ).toBe(200);
    const pair = await (
      await call("/api/devices/" + id + "/pairing", "POST", {}, key)
    ).json();
    expect(pair).not.toHaveProperty("key");
    expect(pair.code).toMatch(/^\d{4}$/);
    const claim = await (
      await call("/api/pair-code", "POST", { device: id, code: pair.code })
    ).json();
    expect(claim).not.toHaveProperty("session");
    const poll = () =>
      fetch(base + "/api/pair/" + pair.token, {
        headers: { "X-Pairing-Claim": claim.claim },
      });
    expect((await (await poll()).json()).session).toBeUndefined();
    expect(
      (
        await call(
          "/api/devices/" + id + "/pairing",
          "PUT",
          { token: pair.token, approve: true },
          "b".repeat(32),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await call(
          "/api/devices/" + id + "/pairing",
          "PUT",
          { token: pair.token, approve: true },
          key,
        )
      ).status,
    ).toBe(200);
    const approved = await (await poll()).json();
    expect(approved.session).toBeTruthy();
    expect(
      (await call("/api/devices/" + id, "GET", undefined, approved.session))
        .status,
    ).toBe(200);
    expect(
      (
        await call(
          "/api/devices/" + id + "/pairing",
          "POST",
          {},
          approved.session,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          "/api/devices/" + id + "/probe",
          "POST",
          {},
          approved.session,
        )
      ).status,
    ).toBe(403);
    for (let i = 0; i < 4; i++)
      expect(
        (await call("/api/pair-code", "POST", { device: id, code: "0000" }))
          .status,
      ).toBe(401);
    expect(
      (await call("/api/pair-code", "POST", { device: id, code: "0000" }))
        .status,
    ).toBe(429);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    await rm(directory, { recursive: true, force: true });
  }
});
