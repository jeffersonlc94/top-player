export function validUrl(raw: string, allowHttp = false) {
  const u = new URL(raw);
  if (u.username || u.password)
    throw Error("Use os campos de credenciais, não credenciais na URL.");
  if (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:"))
    throw Error("Use HTTPS ou autorize explicitamente HTTP nesta fonte.");
  return u;
}
export async function withRequestTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal,
  ms = 20000,
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (parent?.aborted) abort();
  else parent?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, ms);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", abort);
  }
}
export async function request(url: string, signal?: AbortSignal) {
  const r = await fetch(url, {
    signal: signal ?? AbortSignal.timeout(20000),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok)
    throw Error(
      r.status === 401 || r.status === 403
        ? "Problema de autorização"
        : `Erro de conexão (${r.status})`,
    );
  return r;
}
