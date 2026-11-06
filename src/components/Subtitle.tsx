import type { SubtitleStyle } from "../models";
export function plainSubtitle(text: string) {
  return text
    .replace(/\u0000/g, "")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(
      /&(amp|lt|gt|quot|apos);/g,
      (_, key: string) =>
        (
          ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }) as Record<
            string,
            string
          >
        )[key] || "",
    );
}
export function Subtitle({
  text,
  style,
  preview = false,
}: {
  text: string;
  style: SubtitleStyle;
  preview?: boolean;
}) {
  if (!style.enabled || !text) return null;
  const hex = style.background.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  return (
    <div className={`subtitle subtitle-${style.position}`}>
      <span
        style={{
          fontFamily: style.font,
          fontSize: style.size * (preview ? 0.65 : 1),
          fontWeight: style.bold ? 700 : 400,
          color: style.color,
          background: `rgba(${rgb.join(",")},${style.opacity})`,
          WebkitTextStroke: style.outline ? "1px #000" : "0",
          paintOrder: "stroke fill",
          textShadow: style.shadow ? "2px 3px 5px #000" : "none",
        }}
      >
        {plainSubtitle(text)}
      </span>
    </div>
  );
}
