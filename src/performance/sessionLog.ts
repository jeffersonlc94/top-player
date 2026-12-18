const eventsKey = "top-player:diagnostic-events";
const sessionKey = "top-player:diagnostic-session";
type EventKind =
  | "app-start" | "app-exit" | "previous-session-interrupted"
  | "ui-stall" | "script-error" | "rejected-promise"
  | "catalog-start" | "catalog-saved" | "catalog-error"
  | "catalog-read-start" | "catalog-read-done" | "catalog-layout-migrated" | "catalog-layout-failed" | "catalog-artwork-folded"
  | "player-open" | "player-error" | "player-fallback";
type Context = { count?: number; seconds?: number; engine?: "avplay" | "html5"; format?: string; code?: string };
type Entry = { time: string; event: EventKind } & Context;

export function diagnosticEvents(): Entry[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(eventsKey) || "[]");
    return Array.isArray(data) ? data.slice(-80) : [];
  } catch {
    return [];
  }
}

export function recordDiagnostic(event: EventKind, context: Context = {}) {
  try {
    const entries = diagnosticEvents();
    entries.push({ time: new Date().toISOString(), event, ...context });
    localStorage.setItem(eventsKey, JSON.stringify(entries.slice(-80)));
  } catch {}
}

export function closeDiagnosticSession() {
  try {
    localStorage.removeItem(sessionKey);
  } catch {}
}

export function startDiagnosticSession() {
  try {
    if (localStorage.getItem(sessionKey)) recordDiagnostic("previous-session-interrupted");
  } catch {}
  let last = Date.now();
  let wasVisible = !document.hidden;
  const heartbeat = () => {
    const now = Date.now();
    const visible = !document.hidden;
    if (visible && wasVisible && now - last > 20000)
      recordDiagnostic("ui-stall", { seconds: Math.round((now - last) / 1000) });
    last = now;
    wasVisible = visible;
    try {
      if (visible) localStorage.setItem(sessionKey, String(now));
      else closeDiagnosticSession();
    } catch {}
  };
  recordDiagnostic("app-start");
  heartbeat();
  window.setInterval(heartbeat, 10000);
  document.addEventListener("visibilitychange", () => {
    last = Date.now();
    heartbeat();
  });
  window.addEventListener("pagehide", closeDiagnosticSession);
  window.addEventListener("pageshow", heartbeat);
  window.addEventListener("error", (event) => {
    if (event instanceof ErrorEvent) recordDiagnostic("script-error");
  });
  window.addEventListener("unhandledrejection", () => recordDiagnostic("rejected-promise"));
}
