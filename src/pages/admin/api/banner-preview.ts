// banner-style-v1: previews for the Banner style picker in site settings, drawn in the colour being edited
import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
import { heroArt, heroArtBg, brandTone } from "../../../lib/heroArt";
import { palette, styledScene, BANNER_STYLES } from "../../../lib/heroStyles";
export const prerender = false;

export const GET: APIRoute = async ({ url, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return new Response(JSON.stringify({ error: "Not signed in" }), { status: 401, headers: { "content-type": "application/json" } });
  const a = String(url.searchParams.get("accent") || "");
  const accent = /^#?[0-9a-f]{6}$/i.test(a) ? (a.startsWith("#") ? a : "#" + a) : "#2f6f73";
  const mode = ["muted", "vibrant", "original"].includes(String(url.searchParams.get("mode"))) ? String(url.searchParams.get("mode")) : "muted";
  const place = String(url.searchParams.get("place") || "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 40);
  const kind = "area", seed = 4242;
  const tone = brandTone(accent, seed, mode);
  const out: Record<string, { svg: string; bg: string }> = {};
  out.classic = { svg: heroArt(kind, seed, tone.hue, tone.sat, place, "", tone.exact), bg: heroArtBg(kind, tone.hue, tone.sat) };
  const P = palette(accent);
  out.midcentury = { svg: heroArt(kind, seed + 1, tone.hue, tone.sat, place, "", tone.exact, P), bg: P.sky };
  for (const [k] of BANNER_STYLES) if (k !== "midcentury") { const s = styledScene(k, kind, seed, accent, place); if (s) out[k] = { svg: s.svg, bg: s.bg }; }
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
};
