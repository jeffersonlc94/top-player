import { useLayoutEffect, useRef, useState } from "react";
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
      {error && <p role="status">{error}</p>}
    </div>
  );
}
