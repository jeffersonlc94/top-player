import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
type Option = {
  value?: string | number;
  disabled?: boolean;
  children?: React.ReactNode;
};
export function TVSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const {
    children,
    value,
    defaultValue,
    onChange,
    name,
    disabled,
    required,
    ...rest
  } = props;
  const [internal, setInternal] = useState(String(defaultValue ?? "")),
    [open, setOpen] = useState(false),
    [index, setIndex] = useState(0),
    [label, setLabel] = useState("");
  const trigger = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null),
    id = useId();
  const options = Children.toArray(children)
    .filter(isValidElement)
    .map((child) => {
      const p = (child as ReactElement<Option>).props;
      return {
        value: String(p.value ?? p.children ?? ""),
        label: p.children,
        disabled: !!p.disabled,
      };
    });
  const selected = String(value ?? internal);
  useEffect(() => {
    const parent = trigger.current?.closest("label");
    if (parent)
      setLabel(
        Array.from(parent.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent)
          .join(" ")
          .trim(),
      );
  }, []);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  useLayoutEffect(() => {
    if (!open) return;
    const buttons =
      list.current?.querySelectorAll<HTMLElement>("[role=option]");
    const activeOption = buttons?.[index];
    activeOption?.focus({ preventScroll: true });
    const panel = list.current;
    if (activeOption && panel) {
      const optionRect = activeOption.getBoundingClientRect(), panelRect = panel.getBoundingClientRect();
      if (optionRect.top < panelRect.top + 8) panel.scrollTop -= panelRect.top + 8 - optionRect.top;
      else if (optionRect.bottom > panelRect.bottom - 8) panel.scrollTop += optionRect.bottom - panelRect.bottom + 8;
    }
    const keepFocus = (event: FocusEvent) => {
      if (activeOption && event.target instanceof Node && !list.current?.contains(event.target)) {
        event.stopPropagation();
        activeOption?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("focusin", keepFocus, true);
    return () => document.removeEventListener("focusin", keepFocus, true);
  }, [open, index]);
  const choose = (i: number) => {
    const option = options[i];
    if (!option || option.disabled) return;
    setInternal(option.value);
    onChange?.({
      target: { value: option.value },
      currentTarget: { value: option.value },
    } as any);
    close();
  };
  return (
    <span className="tv-select">
      <button
        ref={trigger}
        id={rest.id}
        type="button"
        role="combobox"
        aria-label={rest["aria-label"] || label || undefined}
        aria-labelledby={rest["aria-labelledby"]}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
        onClick={() => {
          setIndex(
            Math.max(
              0,
              options.findIndex((o) => o.value === selected && !o.disabled) >= 0
                ? options.findIndex((o) => o.value === selected)
                : options.findIndex((o) => !o.disabled),
            ),
          );
          setOpen(true);
        }}
      >
        {options.find((o) => o.value === selected)?.label || "Selecionar"}{" "}
        <span aria-hidden="true">⌄</span>
      </button>
      {name && <input type="hidden" name={name} value={selected} />}{" "}
      {open &&
        createPortal(
          <div
            className="tv-select-backdrop"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <div
              ref={list}
              id={id}
              className="tv-options"
              role="listbox"
              aria-label={rest["aria-label"] || "Selecionar opção"}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.keyCode === 10009) {
                  e.stopPropagation();
                  e.preventDefault();
                  close();
                } else if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Tab") {
                  e.stopPropagation();
                  e.preventDefault();
                  const direction = e.key === "ArrowUp" || e.shiftKey ? -1 : 1;
                  let next = index, cursor = index;
                  for (let n = 0; n < options.length; n++) {
                    const candidate = cursor + direction;
                    if (candidate < 0 || candidate >= options.length) break;
                    cursor = candidate;
                    if (!options[cursor].disabled) { next = cursor; break; }
                  }
                  setIndex(next);
                } else if (e.key === "Enter") {
                  e.stopPropagation();
                  e.preventDefault();
                  choose(index);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.stopPropagation();
                  e.preventDefault();
                }
              }}
            >
              {options.map((option, i) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  data-value={option.value}
                  aria-selected={selected === option.value}
                  disabled={option.disabled}
                  onFocus={() => setIndex(i)}
                  onClick={() => choose(i)}
                >
                  {option.label}
                  {selected === option.value ? " ✓" : ""}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
