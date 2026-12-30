// light-accent-v1: white on a gold or yellow accent can't be read. For those accents only, buttons get dark text (--on-accent)
// and accent-coloured text gets a deeper shade of the same colour (--accent-text). Every other accent keeps the standard look.
const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const onWhite = (rgb: number[]) => 1.05 / (lum(rgb) + 0.05);
export function accentInk(hex: unknown): string {
  const m = String(hex || "").trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return "";
  let rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  if (onWhite(rgb) >= 2.2) return "";
  while (onWhite(rgb) < 4.6) rgb = rgb.map((v) => Math.floor(v * 0.96));
  return ` --on-accent: #1d2b2f; --accent-text: #${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")};`;
}
