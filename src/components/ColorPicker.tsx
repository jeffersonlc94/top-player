import { useId, useLayoutEffect, useRef, useState } from "react";
const colors = [
  "#ef3340",
  "#ff8844",
  "#f2c94c",
  "#34d399",
  "#40bfff",
  "#a78bfa",
  "#ffffff",
  "#000000",
];
function paletteHex(hue: number, saturation: number, lightness: number) {
  const amplitude = saturation * Math.min(lightness, 1 - lightness);
  const component = (offset: number) => {
    const phase = (offset + hue / 30) % 12;
    const intensity = lightness - amplitude * Math.max(-1, Math.min(phase - 3, 9 - phase, 1));
    return Math.round(intensity * 255).toString(16).padStart(2, "0");
  };
  return "#" + [0, 8, 4].map(component).join("");
}
const palette = [
  ...[0.92, 0.8, 0.68, 0.54, 0.44, 0.32, 0.2].flatMap((lightness) =>
    Array.from({ length: 12 }, (_, index) => paletteHex(index * 30, 0.93, lightness)),
  ),
  ...Array.from({ length: 12 }, (_, index) => paletteHex(0, 0, 1 - index / 11)),
];
export function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  const [draft, setDraft] = useState(value),
    [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [paletteColor, setPaletteColor] = useState(value);
  const paletteDialog = useRef<HTMLDialogElement>(null);
  const paletteButton = useRef<HTMLButtonElement>(null);
  const paletteApply = useRef<HTMLButtonElement>(null);
  const paletteTitle = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const applyButton = useRef<HTMLButtonElement>(null);
  const previousDraft = useRef(draft);
  useLayoutEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);
  return (
    <div className="color-picker">
      <span className="field-title">{label}</span>
      <div className="color-swatches">
        {colors.map((color) => (
          <button
            type="button"
            key={color}
            aria-label={`${label} ${color}`}
            aria-pressed={value === color}
            style={{ background: color }}
            onClick={() => {
              setDraft(color);
              setError("");
              onChange(color);
            }}
          />
        ))}
      </div>
      <div className="actions">
        <button ref={paletteButton} type="button" aria-haspopup="dialog" onClick={() => {
          setPaletteColor(value);
          const dialog = paletteDialog.current;
          dialog?.showModal();
          const swatches = Array.from(dialog?.querySelectorAll<HTMLButtonElement>(".color-palette-grid button") || []);
          (swatches.find((button) => button.value === value.toLowerCase()) || swatches[0])?.focus();
        }}>
          Abrir paleta de cores
        </button>
        {editing ? (
          <input
            data-edit-on-focus
            ref={input}
            aria-label={`${label} hexadecimal`}
            value={draft}
            maxLength={7}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                applyButton.current?.focus();
              } else if (e.key === "Escape" || e.keyCode === 10009) {
                e.preventDefault();
                e.stopPropagation();
                setDraft(previousDraft.current);
                setEditing(false);
                requestAnimationFrame(() => editButton.current?.focus());
              }
            }}
            placeholder="#ef3340"
          />
        ) : (
          <button
            ref={editButton}
            className="color-edit"
            type="button"
            aria-label={`Editar ${label.toLowerCase()}: ${draft}`}
            onClick={() => {
              previousDraft.current = draft;
              setEditing(true);
            }}
          >
            {draft || "#ef3340"}
          </button>
        )}
        <button
          ref={applyButton}
          type="button"
          onClick={() => {
            if (/^#[0-9a-f]{6}$/i.test(draft)) {
              onChange(draft);
              setError("");
            } else setError("Use # seguido de 6 caracteres hexadecimais.");
          }}
        >
          Aplicar cor
        </button>
      </div>
      <dialog className="modal color-palette-dialog" ref={paletteDialog} aria-labelledby={paletteTitle}
        onClose={() => paletteButton.current?.focus()}>
        <h2 id={paletteTitle}>Paleta de cores · {label}</h2>
        <div className="color-palette-grid">
          {palette.map((color, index) => (
            <button type="button" key={color} value={color} aria-label={`Cor ${color}`}
              aria-pressed={paletteColor.toLowerCase() === color} style={{ backgroundColor: color }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowDown" || index < palette.length - 12) return;
                e.preventDefault();
                e.stopPropagation();
                paletteApply.current?.focus();
              }}
              onClick={() => setPaletteColor(color)} />
          ))}
        </div>
        <div className="actions">
          <output className="color-palette-preview" aria-label="Cor escolhida">
            <span style={{ backgroundColor: paletteColor }} aria-hidden="true" />
            {paletteColor}
          </output>
          <button type="button" onClick={() => paletteDialog.current?.close()}>Cancelar</button>
          <button ref={paletteApply} type="button" className="primary" onClick={() => {
            setDraft(paletteColor);
            setError("");
            onChange(paletteColor);
            paletteDialog.current?.close();
          }}>Aplicar cor</button>
        </div>
      </dialog>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
