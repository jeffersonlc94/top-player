import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { deviceIdentity } from "../services/device";
export function DevicePairing({ base }: { base: string }) {
  const [pair, setPair] = useState<any>(null),
    [image, setImage] = useState(""),
    [notice, setNotice] = useState(""),
    [now, setNow] = useState(Date.now());
  const identity = deviceIdentity();
  const request = async (method = "GET", body?: unknown) => {
    const r = await fetch(
      new URL("/api/devices/" + identity.id + "/pairing", base),
      {
        method,
        headers: {
          Authorization: "Bearer " + identity.key,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!r.ok) throw Error();
    return r.json();
  };
  const generate = async () => {
    setNotice("Conectando ao painel local…");
    setPair(null);
    setImage("");
    try {
      if (
        ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(
          new URL(base).hostname,
        )
      )
        throw Error();
      const value = await request("POST");
      const url = new URL("/", base);
      url.hash = "pair=" + value.token;
      const png = await QRCode.toDataURL(url.href, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      setNow(Date.now());
      setPair(value);
      setImage(png);
      setNotice(
        "Aponte a câmera do celular. Depois, confirme o código nesta TV.",
      );
    } catch {
      setNotice(
        "Painel indisponível ou TV ainda não registrada. Mantenha o serviço do computador ligado e aguarde a conexão.",
      );
    }
  };
  useEffect(() => {
    if (base) void generate();
  }, [base]);
  useEffect(() => {
    if (!pair) return;
    let stopped = false;
    const poll = async () => {
      setNow(Date.now());
      if (Date.now() >= pair.expires) return;
      try {
        const data = await request();
        const current = data.requests.find((p: any) => p.token === pair.token);
        if (!stopped && current) setPair(current);
        else if (!stopped) setNotice("Pedido encerrado. Gere um novo código.");
      } catch {
        if (!stopped) setNotice("Conexão com o painel indisponível.");
      }
    };
    const t = setInterval(() => void poll(), 1500);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [base, pair?.token]);
  const decide = async (approve: boolean) => {
    try {
      await request("PUT", { token: pair.token, approve });
      setNotice(
        approve
          ? "Celular autorizado. A página de gerenciamento abrirá no celular."
          : "Pedido recusado.",
      );
      setPair(approve ? { ...pair, status: "approved" } : null);
      setImage("");
    } catch {
      setNotice("Pedido expirado ou painel indisponível.");
    }
  };
  return (
    <section className="device-pairing">
      <h3>Acessar pelo celular</h3>
      {!base ? (
        <p>Configure o endereço real do painel local para gerar o QR Code.</p>
      ) : (
        <>
          <p>
            O computador que hospeda o painel deve estar ligado e na mesma rede
            da TV e do celular.
          </p>
          {pair && now < pair.expires && pair.status !== "approved" && (
            <div className="device-code">
              <span>Device Key</span>
              <strong>{pair.code}</strong>
              <small>
                4 números · expira em{" "}
                {Math.max(0, Math.ceil((pair.expires - now) / 1000))} s.
                Confirme o acesso nesta TV.
              </small>
            </div>
          )}
          {image &&
            pair &&
            now < pair.expires &&
            pair.status !== "approved" && (
              <img
                width="240"
                height="240"
                src={image}
                alt="QR Code temporário de pareamento"
              />
            )}
          {pair?.status === "claimed" && now < pair.expires && (
            <div className="pair-approval">
              <h3>O celular mostra o código {pair.code}?</h3>
              <p>Autorize somente se você iniciou este acesso.</p>
              <button onClick={() => decide(true)}>Autorizar celular</button>
              <button onClick={() => decide(false)}>Recusar</button>
            </div>
          )}
          {pair && now >= pair.expires && <p>Código expirado.</p>}
          <button onClick={() => void generate()}>Gerar novo QR Code</button>
        </>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
