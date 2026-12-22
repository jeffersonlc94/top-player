import { useRef, type KeyboardEvent } from "react";
const CHARACTERS = Array.from("abcdefghijklmnopqrstuvwxyz1234567890");
/** Leva o foco ao teclado da pesquisa, na última tecla usada. */
export function focusSearchPad(root: ParentNode | null | undefined) {
  const pad = root?.querySelector<HTMLElement>(".search-pad");
  const key = pad?.querySelector<HTMLElement>('[data-last-key="true"]') || pad?.querySelector<HTMLElement>("button");
  key?.focus();
  return !!key;
}
/** Teclado que fica na tela, ao lado dos resultados, em vez de abrir por cima deles. */
export function SearchPad({
  value,
  onChange,
  columns = 6,
  onExit,
}: {
  value: string;
  onChange: (value: string) => void;
  columns?: number;
  /** Saída pela borda; devolve true quando já moveu o foco. */
  onExit?: (direction: "up" | "down" | "right") => boolean | void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const span = columns / 3;
  const actions: [string, () => void][] = [
    ["Espaço", () => onChange(value + " ")],
    ["Apagar", () => onChange(value.slice(0, -1))],
    ["Limpar", () => onChange("")],
  ];
  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = Array.from(root.current?.querySelectorAll<HTMLElement>("button") || []);
    const index = keys.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (!event.ctrlKey && !event.metaKey && !event.altKey && (event.key.length === 1 || event.key === "Backspace")) {
      handled();
      onChange(event.key === "Backspace" ? value.slice(0, -1) : value + event.key);
      return;
    }
    const action = index - CHARACTERS.length;
    const column = action >= 0 ? action * span : index % columns;
    const last = action >= 0 ? action === actions.length - 1 : column === columns - 1;
    let next: number | undefined;
    if (event.key === "ArrowLeft") {
      if (!column) return;
      next = index - 1;
    } else if (event.key === "ArrowRight") {
      if (last) {
        if (onExit?.("right")) handled();
        return;
      }
      next = index + 1;
    } else if (event.key === "ArrowUp") {
      next = action >= 0 ? CHARACTERS.length - columns + column : index - columns;
      if (next < 0) {
        handled();
        onExit?.("up");
        return;
      }
    } else if (event.key === "ArrowDown") {
      if (action >= 0) {
        handled();
        onExit?.("down");
        return;
      }
      next = index + columns < CHARACTERS.length ? index + columns : CHARACTERS.length + Math.floor(column / span);
    } else return;
    handled();
    keys[next]?.focus();
  };
  return (
    <div
      ref={root}
      className="search-pad"
      role="group"
      aria-label="Teclado da pesquisa"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      onKeyDown={navigate}
      onFocus={(event) => {
        root.current?.querySelector("[data-last-key]")?.removeAttribute("data-last-key");
        event.target.setAttribute("data-last-key", "true");
      }}
    >
      {CHARACTERS.map((character) => (
        <button key={character} type="button" onClick={() => onChange(value + character)}>
          {character}
        </button>
      ))}
      {actions.map(([label, run]) => (
        <button key={label} type="button" style={{ gridColumn: `span ${span}` }} onClick={run}>
          {label}
        </button>
      ))}
    </div>
  );
}
