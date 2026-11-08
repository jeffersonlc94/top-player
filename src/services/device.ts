export function deviceIdentity() {
  let id = localStorage.getItem("top-player:device-id"),
    key = localStorage.getItem("top-player:device-key");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("top-player:device-id", id);
  }
  if (!key) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    localStorage.setItem("top-player:device-key", key);
  }
  let ip = "",
    mac = "";
  try {
    ip = (window as any).webapis?.network?.getIp() || "";
    mac = (window as any).webapis?.network?.getMac() || "";
  } catch {}
  let pin = localStorage.getItem("top-player:device-pin");
  if (!pin || !/^\d{4}$/.test(pin)) {
    pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
    localStorage.setItem("top-player:device-pin", pin);
  }
  return { id, key, pin, ip, mac };
}
