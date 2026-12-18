// Sem 0/O, 1/I/L: fáceis de confundir ao digitar no celular.
const KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const DEVICE_KEY = /^[A-HJKMNP-Z2-9]{8}$/;
function randomDevicePin(previous = "") {
  let pin: string;
  do {
    // 256 % 31 != 0: descarta bytes acima de 247 para não enviesar a distribuição.
    pin = "";
    while (pin.length < 8) {
      const byte = crypto.getRandomValues(new Uint8Array(1))[0];
      if (byte < 248) pin += KEY_ALPHABET[byte % KEY_ALPHABET.length];
    }
  } while (pin === previous);
  return pin;
}
/** Normaliza o que foi digitado: ignora espaços, hífens e caixa. */
export function normalizeDeviceKey(value: unknown) {
  return typeof value === "string" ? value.replace(/[\s-]/g, "").toUpperCase() : "";
}
export function formatDeviceKey(key: string) {
  return key.length === 8 ? key.slice(0, 4) + "-" + key.slice(4) : key;
}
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
  if (!pin || !DEVICE_KEY.test(pin)) {
    pin = randomDevicePin();
    localStorage.setItem("top-player:device-pin", pin);
  }
  return { id, key, pin, ip, mac };
}

export function resetDevicePin() {
  const pin = randomDevicePin(deviceIdentity().pin);
  localStorage.setItem("top-player:device-pin", pin);
  window.dispatchEvent(new Event("top-player:device-key-changed"));
  return deviceIdentity();
}
