import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { focusSearchPad } from "./SearchPad";
type KeyboardField = HTMLInputElement | HTMLTextAreaElement;
export function Keyboard() {
  const [target, setTarget] = useState<KeyboardField | null>(null),
    [value, setValue] = useState(""),
    [upper, setUpper] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (target) dialog.current?.showModal();
  }, [target]);
  useEffect(() => {
    if (!target) return;
    const update = () => setValue(target.value);
    target.addEventListener("input", update);
    return () => target.removeEventListener("input", update);
  }, [target]);
  useEffect(() => {
    if (preview.current) preview.current.scrollTop = preview.current.scrollHeight;
  }, [value]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (target && (e.key === "Escape" || e.key === "BrowserBack" || e.key === "GoBack" || e.keyCode === 10009)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        dialog.current?.close();
        target.focus();
        setTarget(null);
        return;
      }
      if (
        e.key !== "Enter" ||
        !(e.target instanceof HTMLTextAreaElement ||
          (e.target instanceof HTMLInputElement &&
            ["text", "url", "password", "search", "email", "tel", "number"].includes(e.target.type)))
      )
        return;
      if (e.target.hasAttribute("data-search-field")) {
        // A pesquisa tem teclado próprio na tela; OK no campo leva até ele.
        e.preventDefault();
        e.stopImmediatePropagation();
        focusSearchPad(document);
        return;
      }
      if (e.target.hasAttribute("data-edit-on-focus") || e.target.hasAttribute("data-inline-keyboard")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      setValue(e.target.value);
      setTarget(e.target);
    };
    // Handle OK before the document remote handler can activate the native IME.
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [target]);
  if (!target) return null;
  const numeric = target.inputMode === "numeric";
  const write = (value: string) => {
    const max = target.maxLength;
    const setter = Object.getOwnPropertyDescriptor(
      target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(target, max < 0 ? value : value.slice(0, max));
    target.dispatchEvent(new Event("input", { bubbles: true }));
    setValue(target.value);
  };
  const close = () => {
    dialog.current?.close();
    target.focus();
    setTarget(null);
  };
  return createPortal(
      <dialog ref={dialog} className={`modal keyboard-layer keyboard-dialog ${numeric ? "keyboard-numeric" : ""}`}
        aria-label="Teclado" onCancel={(event) => { event.preventDefault(); close(); }}>
        <h2>Teclado</h2>
        <div className="keyboard-value" ref={preview}>
          {target.type === "password"
            ? "•".repeat(value.length) || "Digite com as setas e OK"
            : value || "Digite com as setas e OK"}
        </div>
        <div className="keyboard">
          {!numeric && <div className="keyboard-characters">
            {(upper ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "abcdefghijklmnopqrstuvwxyz")
              .concat(":/._-?=&@%+#")
              .split("")
              .map((c) => (
                <button key={c} onClick={() => write(target.value + c)}>
                  {c}
                </button>
              ))}
          </div>}
          <div className="keyboard-numbers" role="group" aria-label="Teclado numérico">
            {Array.from("7894561230", (digit) => (
              <button key={digit} onClick={() => write(target.value + digit)}>
                {digit}
              </button>
            ))}
          </div>
        </div>
        <div className="actions">
          {!numeric && <button onClick={() => setUpper(!upper)}>Maiúsculas</button>}
          {!numeric && <button onClick={() => write(target.value + " ")}>Espaço</button>}
          <button onClick={() => write(target.value.slice(0, -1))}>
            Apagar
          </button>
          <button onClick={() => write("")}>Limpar</button>
          <button autoFocus onClick={close}>
            Concluir
          </button>
        </div>
      </dialog>,
    document.body,
  );
}
