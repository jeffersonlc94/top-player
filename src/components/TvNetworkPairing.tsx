import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useStore } from "../app/store";
import { useTvNetwork, newTvInvitation, decideTvAccess } from "../lan/server";
export function TvNetworkPairing() {
  const { status, origin, invitation, requests } = useTvNetwork();
  const enabled = useStore((s) => s.settings.tvNetworkEnabled);
  const [image, setImage] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let active = true;
    setImage("");
    if (origin && invitation)
      void QRCode.toDataURL(origin + "/#pair=" + invitation.token, {
        width: 256,
        margin: 2,
        errorCorrectionLevel: "M",
      }).then((value) => {
        if (active) setImage(value);
      });
    return () => {
      active = false;
    };
  }, [origin, invitation]);
  return (
    <div className="tv-network-pairing">
      <label>
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) =>
            void useStore.getState().configure({
              ...useStore.getState().settings,
              tvNetworkEnabled: e.target.checked,
            })
          }
        />
        Permitir acesso pelo celular nesta rede
      </label>
      <p
        className={`connection-state ${origin ? "online" : "offline"}`}
        role="status"
      >
        <span className="status-dot" />
        {status}
      </p>
      {!enabled ? (
        <p>
          Ative para o celular acessar o TOP PLAYER diretamente nesta TV, sem
          computador.
        </p>
      ) : origin ? (
        <>
          <p>
            Conecte o celular ao mesmo Wi-Fi, escaneie o QR Code e informe o
            MAC e a Device Key exibidos na TV.
          </p>
          {image && invitation && now < invitation.expires ? (
            <img
              className="device-qr"
              src={image}
              alt="QR Code para acessar esta TV"
            />
          ) : (
            <p>Gere um novo QR Code para conectar outro celular.</p>
          )}
          {invitation && now < invitation.expires && (
            <p>
              QR Code válido por mais{" "}
              {Math.ceil((invitation.expires - now) / 1000)} segundos.
            </p>
          )}
          <button onClick={newTvInvitation}>Gerar novo QR Code</button>
          <p className="panel-address">{origin}</p>
          <p>
            O acesso fica disponível enquanto o TOP PLAYER estiver aberto.
            Desligue esta opção para encerrar todos os acessos.
          </p>
        </>
      ) : (
        <p>
          {status.startsWith("Iniciando")
            ? "Preparando o acesso pela rede…"
            : "Não foi possível abrir o acesso. Verifique a conexão de rede da TV."}
        </p>
      )}
      {requests.map((request) => (
        <div className="pair-request" key={request.token}>
          <h3>Autorizar celular?</h3>
          <p>
            Confira no celular o código <strong>{request.code}</strong>.
          </p>
          <div className="actions">
            <button onClick={() => decideTvAccess(request.token, true)}>
              Autorizar celular
            </button>
            <button onClick={() => decideTvAccess(request.token, false)}>
              Recusar
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
