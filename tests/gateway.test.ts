import { it, expect } from "vitest";
import { spawn } from "node:child_process";
it("gateway real autentica saúde e recusa sessões não autorizadas", async () => {
  const port = 28787,
    token = "synthetic-test-token-24-characters";
  const processHandle = spawn(
    process.execPath,
    ["--import", "tsx", "gateway/src/server.ts"],
    {
      env: {
        ...process.env,
        PORT: String(port),
        GATEWAY_TOKEN: token,
        ALLOWED_HOSTS: "media.example",
        PUBLIC_URL: "https://gateway.example",
        WG_INTERFACE: "",
        REQUIRE_VPN: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Gateway não iniciou")),
        10000,
      );
      processHandle.stdout.once("data", () => {
        clearTimeout(timeout);
        resolve();
      });
      processHandle.once("error", reject);
      processHandle.once("exit", (code) => {
        if (code) reject(Error("Gateway falhou"));
      });
    });
    const base = `http://127.0.0.1:${port}`;
    expect((await fetch(base + "/health")).status).toBe(401);
    const response = await fetch(base + "/health", {
      headers: { Authorization: "Bearer " + token },
    });
    expect(response.status).toBe(200);
    expect((await response.json()).vpn).toBe("unknown");
    expect(
      (
        await fetch(base + "/session", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: "https://localhost/private" }),
        })
      ).status,
    ).toBe(400);
  } finally {
    processHandle.kill();
  }
}, 15000);
