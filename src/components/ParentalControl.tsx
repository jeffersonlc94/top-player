import { useEffect, useRef, useState } from "react";
import { useStore } from "../app/store";
import { encodeParentalPin, useParentalAccess, verifyParentalPin } from "../security/parental";
import { ParentalFolders } from "./ParentalFolders";

export interface ParentalRequest {
  name: string;
  folders: string[];
  onUnlock: () => void;
  onCancel: () => void;
}
export function ParentalControl({ manage = false, request }: { manage?: boolean; request?: ParentalRequest }) {
  const stored = useStore((state) => state.settings.parentalPin);
  const active = useStore((state) => state.settings.parentalEnabled);
  const enabled = !!stored && active !== false;
  const unlocked = useParentalAccess((state) => state.unlocked);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const switchTrigger = useRef<HTMLInputElement>(null);
  const restoreSwitch = useRef(false);
  const keypad = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState("");
  const [nextPin, setNextPin] = useState("");
  const [editing, setEditing] = useState<"pin" | "next">("pin");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  type Action = "pin" | "folders" | "enable" | "disable";
  const [action, setAction] = useState<Action>("pin");
  const [authorized, setAuthorized] = useState(false);
  const open = (action: Action = "pin") => {
    setPin("");
    setNextPin("");
    setNotice("");
    setAuthorized(false);
    setAction(action);
    setEditing(stored ? "pin" : "next");
    dialog.current?.showModal();
  };
  useEffect(() => {
    if (request) open();
  }, [request]);
  const close = () => dialog.current?.close();
  const submit = async () => {
    setBusy(true);
    try {
      if (stored) await verifyParentalPin(pin, stored);
      if (manage && action === "folders") {
        setAuthorized(true);
        return;
      }
      if (manage) {
        if (action === "enable" || action === "disable") {
          await useStore.getState().configure({ parentalEnabled: action === "enable" });
        } else {
          const parentalPin = await encodeParentalPin(nextPin);
          await useStore.getState().configure({ parentalPin, parentalEnabled: true });
        }
        useParentalAccess.setState({ unlocked: false, folders: [] });
      } else if (request) {
        useParentalAccess.setState((state) => ({ folders: [...new Set([...state.folders, ...request.folders])] }));
      } else useParentalAccess.setState({ unlocked: true });
      close();
      request?.onUnlock();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível salvar o PIN.");
    } finally { setBusy(false); }
  };
  const write = (value: string) => (editing === "pin" ? setPin : setNextPin)(value.slice(0, 4));
  const value = editing === "pin" ? pin : nextPin;
  const field = (name: "pin" | "next", label: string) => <label>
    {label}
    <input type="password" inputMode="numeric" readOnly data-inline-keyboard data-pin-field={name} maxLength={4}
      value={name === "pin" ? pin : nextPin} aria-label={label}
      onChange={(event) => (name === "pin" ? setPin : setNextPin)(event.target.value.replace(/\D/g, "").slice(0, 4))}
      onClick={() => {
        setEditing(name);
        keypad.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }}
      onFocus={() => setEditing(name)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          keypad.current?.querySelector<HTMLButtonElement>("button")?.focus();
        }
      }} />
  </label>;
  if (!manage && !enabled) return null;
  const label = manage ? stored ? "Alterar PIN do controle dos pais" : "Ativar controle dos pais"
    : unlocked ? "Bloquear controle dos pais" : "Desbloquear controle dos pais";
  return <div className="parental-control">
    {manage && <p>Defina o PIN e escolha as pastas de Filmes e Séries que exigem autorização. Marque uma pasta para bloquear e desmarque para liberar.</p>}
    {manage && <label>
      <input ref={switchTrigger} type="checkbox" role="switch" aria-label="Ativar controle dos pais" checked={enabled}
        onChange={() => {
          restoreSwitch.current = true;
          open(enabled ? "disable" : stored ? "enable" : "pin");
        }} /> Controle dos pais {enabled ? "ativado" : "desativado"}
    </label>}
    {!request && <>
      {(!manage || stored) && <button ref={trigger} title="Controle dos pais" aria-label={label} onClick={() => {
        restoreSwitch.current = false;
        if (!manage && unlocked) useParentalAccess.setState({ unlocked: false, folders: [] });
        else open();
      }}><span aria-hidden="true">🔒 </span><span className="parental-label">{label}</span></button>}
      {manage && stored && <button onClick={() => { restoreSwitch.current = false; open("folders"); }}>Escolher pastas bloqueadas</button>}
    </>}
    <dialog ref={dialog} className="modal parental-dialog" aria-label="Controle dos pais"
      onClose={() => {
        if (restoreSwitch.current) switchTrigger.current?.focus();
        else trigger.current?.focus();
        request?.onCancel();
      }}>
      {authorized && action === "folders" ? <ParentalFolders onClose={close} /> : <>
        <h2>{request ? "🔒 " + request.name : "Controle dos pais"}</h2>
        <form onKeyDown={(event) => {
          if (/^\d$/.test(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            write(value + event.key);
          } else if (event.key === "Backspace") {
            event.preventDefault();
            event.stopPropagation();
            write(value.slice(0, -1));
          }
        }} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {stored && field("pin", "PIN atual")}
          {manage && action === "pin" && field("next", "Novo PIN (4 números)")}
          <p>Digite {editing === "pin" ? "o PIN atual" : "o novo PIN"} com os números do controle ou com as setas e OK.</p>
          <div ref={keypad} className="parental-keypad" role="group" aria-label="Teclado numérico do PIN"
            onKeyDown={(event) => {
              if (!event.key.startsWith("Arrow")) return;
              const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
              const index = buttons.indexOf(event.target as HTMLButtonElement);
              if (index < 0) return;
              event.preventDefault();
              event.stopPropagation();
              const column = index % 3;
              if (event.key === "ArrowUp") {
                if (index >= 3) buttons[index - 3].focus();
                else event.currentTarget.closest("form")
                  ?.querySelector<HTMLInputElement>('input[data-pin-field="' + editing + '"]')?.focus();
              } else if (event.key === "ArrowDown") {
                if (index + 3 < buttons.length) buttons[index + 3].focus();
                else {
                  const actions = event.currentTarget.closest("form")
                    ?.querySelectorAll<HTMLButtonElement>(".parental-actions button:not(:disabled)");
                  actions?.[Math.min(column, actions.length - 1)]?.focus();
                }
              } else if (event.key === "ArrowLeft" && column > 0) buttons[index - 1].focus();
              else if (event.key === "ArrowRight" && column < 2) buttons[index + 1]?.focus();
            }}>
            {Array.from("7894561230").map((digit) => <button type="button" key={digit} onClick={() => write(value + digit)}>{digit}</button>)}
            <button type="button" onClick={() => write(value.slice(0, -1))}>Apagar</button>
            <button type="button" onClick={() => write("")}>Limpar</button>
          </div>
          <p role="status">{notice}</p>
          <div className="actions parental-actions">
            <button disabled={busy}>{manage ? action === "disable" ? "Desativar" : action === "enable" ? "Ativar" : action === "folders" ? "Continuar" : "Salvar PIN" : "Desbloquear"}</button>
            <button type="button" onClick={close}>Cancelar</button>
          </div>
        </form>
      </>}
    </dialog>
  </div>;
}
