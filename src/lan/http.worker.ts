declare const tizentvwasm: any;
const scope: any = self;
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
let listener: number | undefined,
  timer: ReturnType<typeof setTimeout> | undefined,
  origin = "",
  nextConnection = 0;
const clients = new Map<
  number,
  {
    connection: number;
    data: Uint8Array;
    until: number;
    dispatched?: boolean;
    output?: Uint8Array;
    sent: number;
  }
>();
function close(fd: number) {
  try {
    tizentvwasm.SocketsManager.close(fd);
  } catch {}
  clients.delete(fd);
}
function respond(
  fd: number,
  status: number,
  body: string,
  type = "application/json; charset=utf-8",
) {
  const client = clients.get(fd);
  if (!client) return;
  const bytes = encoder.encode(body);
  const header = encoder.encode(
    `HTTP/1.1 ${status} ${status === 200 ? "OK" : "Request rejected"}\r\nContent-Type: ${type}\r\nContent-Length: ${bytes.length}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'\r\n\r\n`,
  );
  client.output = new Uint8Array(header.length + bytes.length);
  client.output.set(header);
  client.output.set(bytes, header.length);
  client.until = Date.now() + 10000;
}
function tick() {
  const api = tizentvwasm.SocketsManager;
  for (let i = 0; i < 4 && clients.size < 8; i++) {
    try {
      const fd = api.accept4(listener, tizentvwasm.SockFlags.SOCK_NONBLOCK);
      if (fd < 0) break;
      clients.set(fd, {
        connection: ++nextConnection,
        data: new Uint8Array(),
        until: Date.now() + 8000,
        sent: 0,
      });
    } catch {
      break;
    }
  }
  for (const [fd, c] of clients) {
    if (Date.now() > c.until) {
      close(fd);
      continue;
    }
    if (c.output) {
      try {
        c.sent += api.send(fd, c.output.subarray(c.sent), 0);
        if (c.sent >= c.output.length) close(fd);
      } catch {}
      continue;
    }
    if (c.dispatched) continue;
    try {
      const buffer = new Uint8Array(65536),
        size = api.recv(fd, buffer, 0);
      if (size === 0) {
        close(fd);
        continue;
      }
      if (size < 0) continue;
      if (c.data.length + size > 147456) {
        respond(fd, 413, "{}");
        continue;
      }
      const next = new Uint8Array(c.data.length + size);
      next.set(c.data);
      next.set(buffer.subarray(0, size), c.data.length);
      c.data = next;
    } catch {
      continue;
    }
    const raw = decoder.decode(c.data),
      end = raw.indexOf("\r\n\r\n");
    if (end < 0) {
      if (c.data.length > 8192) respond(fd, 431, "{}");
      continue;
    }
    const lines = raw.slice(0, end).split("\r\n"),
      first = lines.shift()!.match(/^(GET|POST) (\/[^ ]*) HTTP\/1\.[01]$/);
    const headers: Record<string, string> = {};
    let invalid = false;
    for (const line of lines) {
      const colon = line.indexOf(":");
      if (colon < 1) {
        invalid = true;
        break;
      }
      const name = line.slice(0, colon).toLowerCase();
      if (name in headers) {
        invalid = true;
        break;
      }
      headers[name] = line.slice(colon + 1).trim();
    }
    const length = Number(headers["content-length"] || 0);
    if (
      !first ||
      invalid ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > 139264 ||
      headers["transfer-encoding"] ||
      headers.host !== origin.slice(7) ||
      (headers.origin && headers.origin !== origin)
    ) {
      respond(fd, 400, "{}");
      continue;
    }
    const headerBytes = encoder.encode(raw.slice(0, end + 4)).length;
    if (c.data.length < headerBytes + length) continue;
    c.dispatched = true;
    scope.postMessage({
      type: "request",
      id: fd,
      connection: c.connection,
      method: first[1],
      path: first[2],
      headers,
      body: decoder.decode(c.data.subarray(headerBytes, headerBytes + length)),
    });
  }
}
scope.onmessage = (event: any) => {
  const data = event.data;
  if (data.op === "response") {
    const client = clients.get(data.id);
    if (client?.dispatched && client.connection === data.connection && !client.output &&
        client.until >= Date.now())
      respond(data.id, data.status, data.body, data.contentType);
    return;
  }
  if (data.op === "stop") {
    clearTimeout(timer);
    timer = undefined;
    for (const fd of clients.keys()) close(fd);
    if (listener !== undefined) close(listener);
    listener = undefined;
    return;
  }
  if (data.op !== "start") return;
  try {
    if (typeof tizentvwasm === "undefined" || !tizentvwasm.SocketsManager)
      throw Error("Sockets indisponíveis");
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(data.ip))
      throw Error("IP da TV indisponível");
    const api = tizentvwasm.SocketsManager;
    listener = api.create(
      "af_inet",
      "sock_stream",
      tizentvwasm.SockFlags.SOCK_NONBLOCK,
    );
    api.bind(
      listener,
      new tizentvwasm.NetAddress(
        "af_inet",
        new Uint8Array(data.ip.split(".").map(Number)),
        8791,
      ),
    );
    api.listen(listener, 8);
    origin = `http://${data.ip}:8791`;
    // 50 ms com conexões abertas; 250 ms ocioso, para não gastar CPU da TV à toa.
    const loop = () => {
      tick();
      timer = setTimeout(loop, clients.size ? 50 : 250);
    };
    loop();
    scope.postMessage({ type: "ready", origin });
  } catch (e) {
    if (listener !== undefined) close(listener);
    scope.postMessage({
      type: "error",
      message: "Não foi possível abrir o acesso de rede nesta TV.",
    });
  }
};

export {};
