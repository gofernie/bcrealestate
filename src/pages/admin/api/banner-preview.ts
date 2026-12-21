// banner-style-v1: previews for the Banner style picker in site settings, drawn in the colour being edited
// landmarks-v1: POST the same with a landmark to preview it in every style
import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
import { heroArt, heroArtBg, brandTone } from "../../../lib/heroArt";
import { palette, styledScene, BANNER_STYLES } from "../../../lib/heroStyles";
import { injectLandmarks, cleanPath, type Landmark } from "../../../lib/landmarks";
export const prerender = false;

function previews(a: string, m: string, placeIn: string, lms: Landmark[], kind = "area") {
  const accent = /^#?[0-9a-f]{6}$/i.test(a) ? (a.startsWith("#") ? a : "#" + a) : "#2f6f73";
  const mode = ["muted", "vibrant", "original"].includes(m) ? m : "muted";
  const place = String(placeIn || "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 40);
  const seed = 4242;
  const tone = brandTone(accent, seed, mode);
  const out: Record<string, { svg: string; bg: string }> = {};
  out.classic = { svg: heroArt(kind, seed, tone.hue, tone.sat, place, "", tone.exact), bg: heroArtBg(kind, tone.hue, tone.sat) };
  const P = palette(accent);
  out.midcentury = { svg: heroArt(kind, seed + 1, tone.hue, tone.sat, place, "", tone.exact, P), bg: P.sky };
  for (const [k] of BANNER_STYLES) if (k !== "midcentury") { const s = styledScene(k, kind, seed, accent, place); if (s) out[k] = { svg: s.svg, bg: s.bg }; }
  if (lms.length) for (const k of Object.keys(out)) out[k].svg = injectLandmarks(out[k].svg, k === "classic" ? "" : k, kind, accent, lms);
  return out;
}
const send = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
const nope = () => new Response(JSON.stringify({ error: "Not signed in" }), { status: 401, headers: { "content-type": "application/json" } });

export const GET: APIRoute = async ({ url, cookies }) => {
  if (!(await getAdminUser(cookies))) return nope();
  return send(previews(String(url.searchParams.get("accent") || ""), String(url.searchParams.get("mode") || ""), String(url.searchParams.get("place") || ""), []));
};

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!(await getAdminUser(cookies))) return nope();
  const b: any = await request.json().catch(() => ({}));
  const list: Landmark[] = (Array.isArray(b.landmarks) ? b.landmarks : []).slice(0, 4)
    .map((l: any) => ({ name: String(l?.name || ""), kind: l?.kind === "ridge" ? "ridge" : "structure", path: cleanPath(l?.path), detail: cleanPath(l?.detail), pos: l?.pos == null ? null : Number(l.pos), size: Number(l?.size) || 100 }))
    .filter((l: Landmark) => l.path);
  return send(previews(String(b.accent || ""), String(b.mode || ""), String(b.place || ""), list, b.kind === "condo" ? "condo" : "area"));
};