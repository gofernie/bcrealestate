// trend-page-v1: server-rendered chart for a pinned index range, used inside guide pages.
// Markdown marker (own line):  {{trend:NAN.MOB:2016-09-25:2026-12-01}}
import { trendStats, type TrendStats } from "./trendStats";

export const TREND_MARKER = /\{\{trend:([A-Z0-9.]{2,24}):(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})\}\}/g;
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const mon = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-CA", { month: "short", year: "numeric" });

export function trendSvg(s: TrendStats, miHref: string): string {
  const W = 760, H = 320, L = 56, R = 16, T = 20, B = 34;
  const P = s.points; if (P.length < 2) return "";
  const ts = P.map((p) => Date.parse(p.d)), vs = P.map((p) => p.v);
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const mn = Math.min(...vs), mx = Math.max(...vs), span = (mx - mn) || mx * 0.05;
  const raw = span / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) || raw;
  const lo = Math.floor((mn - span * 0.06) / step) * step, hi = Math.ceil((mx + span * 0.06) / step) * step;
  const X = (t: number) => L + ((t - t0) / ((t1 - t0) || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / ((hi - lo) || 1)) * (H - T - B);
  const up = s.pct >= 0, col = up ? "#1D9E75" : "#C0392B";
  const pts = P.map((p, i) => `${X(ts[i]).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ");
  let grid = "";
  for (let v = lo; v <= hi + 1; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#e8edef"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#7a868f">${money(v)}</text>`;
  const y0 = new Date(t0).getFullYear(), y1 = new Date(t1).getFullYear(), every = Math.max(1, Math.ceil((y1 - y0 + 1) / 7));
  for (let y = y0 + 1; y <= y1; y += every) { const t = Date.UTC(y, 0, 1); if (t <= t0 || t >= t1) continue; grid += `<text x="${X(t).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#7a868f">${y}</text>`; }
  const dot = (i: number) => `<circle cx="${X(ts[i]).toFixed(1)}" cy="${Y(vs[i]).toFixed(1)}" r="5" fill="${col}" stroke="#fff" stroke-width="2"/>`;
  const gid = "tg" + s.ticker.replace(/\W/g, "");
  return `<figure class="guide-trend" style="margin:28px 0 32px;padding:18px 18px 12px;border:1px solid #e3e8e5;border-radius:14px;background:#fff;">
<figcaption style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline;margin:0 0 8px;"><span style="font-weight:700;">${esc(s.ticker)} · ${s.series === "sold" ? "sold-price index" : "asking-price index"}</span><span style="color:${col};font-weight:700;">${up ? "+" : "−"}${Math.abs(s.pct).toFixed(1)}% · ${mon(s.from)} → ${mon(s.to)}</span></figcaption>
<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(`${s.name} index from ${mon(s.from)} to ${mon(s.to)}`)}" style="display:block;height:auto;">
<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".14"/><stop offset=".7" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
${grid}<polygon points="${X(t0).toFixed(1)},${H - B} ${pts} ${X(t1).toFixed(1)},${H - B}" fill="url(#${gid})"/><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>${dot(0)}${dot(P.length - 1)}
<text x="${(X(ts[0]) + 8).toFixed(1)}" y="${(Y(vs[0]) + 18).toFixed(1)}" font-size="12" font-weight="600" fill="#33414b">${money(vs[0])}</text><text x="${(X(ts[P.length - 1]) - 8).toFixed(1)}" y="${(Y(vs[P.length - 1]) - 10).toFixed(1)}" text-anchor="end" font-size="12" font-weight="600" fill="#33414b">${money(vs[P.length - 1])}</text>
</svg>
<p style="margin:8px 0 0;font-size:.82rem;color:#6b746f;">${esc(s.note)} <a href="${esc(miHref)}" style="color: var(--accent-text, var(--accent, #2f6f73));font-weight:600;">See today's live index →</a></p></figure>`;
}

/** Swap every {{trend:...}} paragraph in rendered guide HTML for a chart. Unknown/broken markers are removed. */
export async function swapTrendMarkers(sb: any, html: string, miHref: string): Promise<string> {
  const found = [...html.matchAll(/<p>\s*(\{\{trend:[^}]+\}\})\s*<\/p>/g)];
  if (!found.length) return html;
  let out = html;
  for (const m of found) {
    const mm = [...m[1].matchAll(TREND_MARKER)][0];
    let block = "";
    if (mm) { const r: any = await trendStats(sb, mm[1], mm[2], mm[3]); if (!r.error) block = trendSvg(r, miHref); }
    out = out.replace(m[0], block);
  }
  return out;
}
