// room-map-v1: "how the space is shared out" as an SVG: one panel per floor, each room a block sized to its area.
// The same idea as the brochure's Room sizes page, for the modal and for links the chat assistant can send.
// A guide to proportions, not a floor plan (blocks are arranged by size, not position).

type Room = { name: string; size: string };
type Level = { level: string; rooms: Room[] };

const esc = (t: string) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const ft = (t: string) => { const m = String(t).replace(/''/g, '"').match(/(\d+(?:\.\d+)?)'\s*(?:(\d+)"?)?/); return m ? +m[1] + (+m[2] || 0) / 12 : 0; };
export const roomArea = (size: string) => { const [a, b] = String(size).split(/\s*[×x]\s*/i); const v = ft(a) * ft(b); return v > 4 && v < 3000 ? Math.round(v) : 0; };
const isBath = (n: string) => /bath|ensuite|powder|\dpc/i.test(n);
const levelRank = (l: string) => { const t = l.toLowerCase(); return /main|ground|first|entry/.test(t) ? 0 : /second|upper|top|third|loft/.test(t) ? 1 : /lower|below/.test(t) ? 2 : /basement/.test(t) ? 3 : 4; };
const tint = (n: string) => /bed|primary|master/i.test(n) ? ["#f1ebf8", "#7a5aa6"] : isBath(n) ? ["#e6f3f7", "#2f7f9a"] : /kitchen|dining|pantry/i.test(n) ? ["#fbeee4", "#b0693a"] : /living|family|rec|great|media/i.test(n) ? ["#e8f3ec", "#3f7d5c"] : ["#eef1f3", "#5b6b75"];
const summary = (rooms: Room[]) => {
  const beds = rooms.filter((r) => /bed/i.test(r.name)).length;
  const baths = rooms.filter((r) => isBath(r.name)).reduce((t, r) => t + (/partial|half|powder|2.?pc|2.?piece/i.test(r.name) ? 0.5 : 1), 0);
  return [beds ? `${beds} bed` : "", baths ? `${baths} bath` : ""].filter(Boolean).join(" · ");
};

// Squarified treemap inside (x, y, w, h); items carry an area `a`.
function squarify(items: any[], x: number, y: number, w: number, h: number) {
  const total = items.reduce((t, r) => t + r.a, 0) || 1, scale = (w * h) / total;
  let rest = [...items].sort((a, b) => b.a - a.a).map((r) => ({ ...r, px: r.a * scale }));
  const out: any[] = [];
  const worst = (row: any[], side: number) => { const s = row.reduce((t, r) => t + r.px, 0), mx = Math.max(...row.map((r) => r.px)), mn = Math.min(...row.map((r) => r.px)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  while (rest.length) {
    const side = Math.min(w, h); const row = [rest[0]]; let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) { row.push(rest[i]); i++; }
    const rs = row.reduce((t, r) => t + r.px, 0), horiz = w >= h, thick = rs / (horiz ? h : w);
    let off = 0;
    for (const r of row) {
      const len = r.px / thick;
      out.push(horiz ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (horiz) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(i);
  }
  return out;
}

export function roomMapSvg(levels: Level[], title = "") {
  const W = 760, pad = 20, gap = 26, head = 30;
  const floors = [...levels].sort((a, b) => levelRank(a.level) - levelRank(b.level))
    .map((l) => ({ ...l, items: l.rooms.map((r) => ({ ...r, area: roomArea(r.size) })).map((r) => ({ ...r, a: r.area || (isBath(r.name) ? 45 : 60) })) }))
    .filter((l) => l.items.some((r) => r.area));
  if (!floors.length) return "";
  const total = floors.reduce((t, l) => t + l.items.reduce((s, r) => s + r.a, 0), 0);
  const bodyH = Math.max(320, Math.min(900, total * 0.42));
  let y = pad + (title ? 34 : 0);
  const parts: string[] = [];
  if (title) parts.push(`<text x="${pad}" y="${pad + 18}" font-size="18" font-weight="800" fill="#152536">${esc(title)}</text>`);
  for (const f of floors) {
    const sum = f.items.reduce((s, r) => s + r.a, 0);
    const h = Math.max(150, (bodyH * sum) / total);
    const measured = f.items.reduce((s, r) => s + r.area, 0);
    const right = [summary(f.items), measured ? `about ${measured.toLocaleString("en-US")} sq ft of rooms` : ""].filter(Boolean).join("  ·  ");
    parts.push(`<text x="${pad}" y="${y + 18}" font-size="15" font-weight="800" fill="#152536">${esc(f.level)}</text>`,
      `<text x="${W - pad}" y="${y + 18}" font-size="12" text-anchor="end" fill="#65717c">${esc(right)}</text>`,
      `<line x1="${pad}" x2="${W - pad}" y1="${y + 25}" y2="${y + 25}" stroke="#152536" stroke-width="2"/>`);
    for (const b of squarify(f.items, pad, y + head + 4, W - pad * 2, h)) {
      const [bg, ink] = tint(b.name);
      parts.push(`<rect x="${(b.x + 2).toFixed(1)}" y="${(b.y + 2).toFixed(1)}" width="${Math.max(0, b.w - 4).toFixed(1)}" height="${Math.max(0, b.h - 4).toFixed(1)}" rx="6" fill="${bg}" stroke="${ink}" stroke-opacity=".35"/>`);
      if (b.w > 54 && b.h > 26) {
        const fs = Math.max(10, Math.min(14, (b.w - 16) / Math.max(4, b.name.length * 0.58)));
        const name = b.name.length * fs * 0.58 > b.w - 16 ? b.name.slice(0, Math.max(3, Math.floor((b.w - 16) / (fs * 0.58)) - 1)) + "…" : b.name;
        parts.push(`<text x="${(b.x + 10).toFixed(1)}" y="${(b.y + 10 + fs).toFixed(1)}" font-size="${fs.toFixed(1)}" font-weight="700" fill="#152536">${esc(name)}</text>`);
        if (b.area && b.h > 44) parts.push(`<text x="${(b.x + 10).toFixed(1)}" y="${(b.y + 12 + fs * 2).toFixed(1)}" font-size="11" fill="${ink}">${b.area} sq ft</text>`);
      }
    }
    y += head + 4 + h + gap;
  }
  parts.push(`<text x="${pad}" y="${y}" font-size="11" fill="#65717c">Each block is a room drawn to its size: a guide to proportions, not a floor plan. Sizes are approximate.</text>`);
  const H = y + pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, Segoe UI, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>${parts.join("")}</svg>`;
}
