import { useState } from "react";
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
        <input
          aria-label={`${label} hexadecimal`}
          value={draft}
          maxLength={7}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="#ef3340"
        />
        <button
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
