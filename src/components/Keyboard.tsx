import { useEffect, useRef, useState } from "react";
type KeyboardField = HTMLInputElement | HTMLTextAreaElement;
export function Keyboard() {
  const [target, setTarget] = useState<KeyboardField | null>(null),
    [value, setValue] = useState(""),
    [upper, setUpper] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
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
      if (target && (e.key === "Escape" || e.keyCode === 10009)) {
        e.preventDefault();
        e.stopImmediatePropagation();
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
      e.preventDefault();
      setValue(e.target.value);
      setTarget(e.target);
    };
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, [target]);
  if (!target) return null;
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
    target.focus();
    setTarget(null);
  };
  return (
    <div className="modal-backdrop keyboard-layer">
      <div role="dialog" className="modal">
        <h2>Teclado</h2>
        <div className="keyboard-value" ref={preview}>
          {target.type === "password"
            ? "•".repeat(value.length) || "Digite com as setas e OK"
            : value || "Digite com as setas e OK"}
        </div>
        <div className="keyboard">
          {(upper ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "abcdefghijklmnopqrstuvwxyz")
            .concat("0123456789:/._-?=&@%+#")
            .split("")
            .map((c) => (
              <button key={c} onClick={() => write(target.value + c)}>
                {c}
              </button>
            ))}
        </div>
        <div className="actions">
          <button onClick={() => setUpper(!upper)}>Maiúsculas</button>
          <button onClick={() => write(target.value + " ")}>Espaço</button>
          <button onClick={() => write(target.value.slice(0, -1))}>
            Apagar
          </button>
          <button onClick={() => write("")}>Limpar</button>
          <button autoFocus onClick={close}>
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
