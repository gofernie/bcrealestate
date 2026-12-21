// landmarks-v1: an agent's own landmarks (a building like The Bastion, or a named mountain / ski hill) drawn into the
// illustrated banners in every style. Each landmark is one simple silhouette path plus an optional detail path:
//   structure: box 0..100 x 0..100, base on y=100, sits on the ground left of the homes
//   ridge:     box 0..400 x 0..100, base on y=100, a skyline drawn behind the scene
// Shown on the whole city, or only on the area pages the agent picked. Nothing shows until the agent approves it.
import { createClient } from "@supabase/supabase-js";
import { palette, risoInks } from "./heroStyles";

export type Landmark = { id?: string; name: string; kind: string; path: string; detail?: string | null; city?: string | null; areas?: string[] | null; pos?: number | null; size?: number | null; approved?: boolean };

const SAFE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
export const cleanPath = (d: unknown) => { const s = String(d || "").trim(); return s && s.length <= 12000 && SAFE.test(s) ? s : ""; };

const hx = (c: string) => { const m = String(c).match(/^#?([0-9a-f]{6})$/i); const n = m ? parseInt(m[1], 16) : 0x2f6f73; return [n >> 16, (n >> 8) & 255, n & 255]; };
const th = (r: number[]) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a: string, b: string, t: number) => { const x = hx(a), y = hx(b); return th(x.map((v, i) => v + (y[i] - v) * t)); };
const hsl = (h: number, s: number, l: number) => { h = ((h % 360) + 360) % 360; const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return th([f(0), f(8), f(4)].map((x) => x * 255)); };

const norm = (s: unknown) => String(s || "").trim().toLowerCase().replace(/\s+/g, "-");
export function pickLandmarks(list: unknown, place = "", slug = ""): Landmark[] {
  if (!Array.isArray(list)) return [];
  const p = norm(place), sl = norm(slug);
  return (list as Landmark[]).filter((l) => l && l.approved !== false && cleanPath(l.path) && (!l.city || !p || norm(l.city) === p) && (!l.areas || !l.areas.length || (sl && l.areas.map(norm).includes(sl))));
}

// where the ground line sits in each style's 1200x300 frame
const groundY = (style: string, kind: string) => {
  const w = kind === "waterfront";
  if (style === "linework") return 236;
  if (style === "paper") return w ? 232 : 252;
  if (style === "isometric") return 214;
  if (style === "riso") return w ? 240 : 252;
  return 250; // classic + mid-century
};

function drawOne(l: Landmark, style: string, kind: string, accent: string, i: number): { back: string; front: string } {
  const P = palette(accent || "#2f6f73");
  const G = groundY(style, kind);
  const ridge = l.kind === "ridge";
  const size = Math.max(50, Math.min(160, Number(l.size) || 100)) / 100;
  const pos = Math.max(0, Math.min(100, l.pos == null ? (ridge ? 45 : 32 + i * 14) : Number(l.pos))) / 100;
  const d = cleanPath(l.path), dd = cleanPath(l.detail);
  let tf: string;
  if (ridge) { const w = 1000 * size, h = 175 * size; const cx = 150 + pos * 900; tf = `translate(${(cx - w / 2).toFixed(1)} ${(G - h + 4).toFixed(1)}) scale(${(w / 400).toFixed(3)} ${(h / 100).toFixed(3)})`; }
  else { const s = 1.35 * size; const cx = 40 + pos * 600; tf = `translate(${(cx - 50 * s).toFixed(1)} ${(G - 100 * s + 1).toFixed(1)}) scale(${s.toFixed(3)})`; }
  const ns = ` vector-effect="non-scaling-stroke"`;
  const paperShadow = `<filter id="lmshadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="-1.6" stdDeviation=".7" flood-color="#2b2118" flood-opacity=".34"/></filter>`;
  let body = "";
  if (style === "linework") {
    const fill = ridge ? mix(P.washA, "#f6f1e6", 0.2) : mix(P.washB, "#f6f1e6", 0.45);
    body = `<path d="${d}" fill="${fill}" stroke="${P.pen}" stroke-width="${ridge ? 1 : 1.3}" stroke-linejoin="round"${ns}/>` + (dd ? `<path d="${dd}" fill="${ridge ? "#f6f1e6" : "none"}" stroke="${P.pen}" stroke-width=".8" stroke-linejoin="round"${ns}/>` : "");
  } else if (style === "isometric") {
    const face = ridge ? P.ridges[2] : P.wallC, side = mix(face, "#1b1712", 0.32);
    const off = ridge ? "" : `<path d="${d}" fill="${side}" transform="translate(6 -3)"/>`;
    body = off + `<path d="${d}" fill="${face}"/>` + (dd ? `<path d="${dd}" fill="${ridge ? "#fbf8f2" : mix(P.wallB, "#ffffff", 0.3)}"/>` : "");
  } else if (style === "riso") {
    const ink = risoInks(accent).A1;
    body = `<path d="${d}" fill="${ink}" opacity="${ridge ? 0.42 : 0.9}"/>` + (dd ? `<path d="${dd}" fill="#f4efe3" opacity="${ridge ? 0.8 : 0.95}"/>` : "");
  } else {
    const main = ridge ? P.ridges[2] : mix(P.roofA, P.pen, 0.25), det = ridge ? "#fbf8f2" : P.wallB;
    const sh = style === "paper" ? ` filter="url(#lmshadow)"` : "";
    body = `<path d="${d}" fill="${main}"${sh}/>` + (dd ? `<path d="${dd}" fill="${det}"/>` : "");
  }
  const g = `<g class="lm" data-lm="${String(l.name || "").replace(/[^\w .'-]/g, "").slice(0, 60)}" transform="${tf}">${style === "paper" ? `<defs>${paperShadow}</defs>` : ""}${body}</g>`;
  return ridge ? { back: g, front: "" } : { back: "", front: g };
}

export function injectLandmarks(svg: string, style: string, kind: string, accent: string, list: Landmark[]): string {
  if (!list.length || !svg) return svg;
  let back = "", front = "";
  list.slice(0, 4).forEach((l, i) => { const o = drawOne(l, style, kind, accent, i); back += o.back; front += o.front; });
  let out = svg;
  if (back) out = out.includes("<!--lmb-->") ? out.replace("<!--lmb-->", back) : out.replace(/(<svg[^>]*>(?:<defs>[\s\S]*?<\/defs>)?(?:<rect[^>]*\/>)?)/, `$1${back}`);
  if (front) out = out.includes("<!--lmf-->") ? out.replace("<!--lmf-->", front) : out.replace(/<\/svg>\s*$/, `${front}</svg>`);
  return out;
}

// load a site's approved landmarks onto the site object (cached a minute per site)
const cache = new Map<string, { t: number; rows: Landmark[] }>();
let db: any = null;
export async function loadLandmarks(site: any) {
  if (!site?.id || Array.isArray(site.landmarks)) return site;
  const hit = cache.get(site.id);
  if (hit && Date.now() - hit.t < 60000) { site.landmarks = hit.rows; return site; }
  try {
    db = db || createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await db.from("banner_landmarks").select("id,name,kind,path,detail,city,areas,pos,size,approved").eq("site_id", site.id).eq("approved", true).order("created_at");
    site.landmarks = data || [];
  } catch { site.landmarks = []; }
  cache.set(site.id, { t: Date.now(), rows: site.landmarks });
  return site;
}