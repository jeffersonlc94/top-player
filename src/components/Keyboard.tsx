import { useEffect, useState } from "react";
export function Keyboard() {
  const [target, setTarget] = useState<HTMLInputElement | null>(null),
    [upper, setUpper] = useState(false);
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
        !(e.target instanceof HTMLInputElement) ||
        !["text", "url", "password", "search"].includes(e.target.type)
      )
        return;
      e.preventDefault();
      setTarget(e.target);
    };
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, [target]);
  if (!target) return null;
  const write = (value: string) => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const close = () => {
    target.focus();
    setTarget(null);
  };
  return (
    <div className="modal-backdrop keyboard-layer">
      <div role="dialog" className="modal">
        <h2>Teclado</h2>
        <p>
          {target.type === "password"
            ? "•".repeat(target.value.length)
            : target.value || "Digite com as setas e OK"}
        </p>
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
