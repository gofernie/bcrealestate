// landmarks-v1: an agent's banner landmarks. GET lists them (plus the site's areas for the picker).
// POST actions: draw (AI turns a name + description + optional photo into a silhouette), save, delete.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { logAi } from "../../../lib/aiLog";
import { cleanPath } from "../../../lib/landmarks";
export const prerender = false;

const pick = (k: string) => (import.meta.env as any)[k] ?? process.env[k];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const COLS = "id,name,description,kind,path,detail,city,areas,pos,size,approved,created_at";

async function ctx(cookies: any, siteId: string) {
  const me = await getAdminUser(cookies);
  if (!me) return { err: json({ error: "Not signed in" }, 401) };
  const db = createClient(pick("PUBLIC_SUPABASE_URL"), pick("SUPABASE_SERVICE_ROLE_KEY"));
  const allowed = await allowedSiteIds(db, me);
  if (allowed && !allowed.includes(siteId)) return { err: json({ error: "Not your site" }, 403) };
  const { data: site } = await db.from("sites").select("id,domain,city").eq("id", siteId).maybeSingle();
  if (!site) return { err: json({ error: "Site not found" }, 404) };
  return { me, db, site };
}

export const GET: APIRoute = async ({ url, cookies }) => {
  const c: any = await ctx(cookies, String(url.searchParams.get("site") || ""));
  if (c.err) return c.err;
  const city = String(c.site.city || "").toLowerCase();
  const [{ data: rows, error }, { data: areas }] = await Promise.all([
    c.db.from("banner_landmarks").select(COLS).eq("site_id", c.site.id).order("created_at"),
    c.db.from("area_boundaries").select("area_slug,area_name").in("city", [city, city.replace(/\s+/g, "-")]).order("area_name"),
  ]);
  if (error) return json({ error: "Landmarks table missing. Run the banner_landmarks SQL in Supabase." }, 500);
  return json({ landmarks: rows || [], areas: (areas || []).map((a: any) => ({ slug: a.area_slug, name: a.area_name || a.area_slug })), city });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const b: any = await request.json().catch(() => ({}));
  const c: any = await ctx(cookies, String(b.site || ""));
  if (c.err) return c.err;
  const { db, site, me } = c;

  if (b.action === "delete") {
    await db.from("banner_landmarks").delete().eq("id", String(b.id || "")).eq("site_id", site.id);
    return json({ ok: true });
  }

  if (b.action === "save") {
    const path = cleanPath(b.path);
    if (!path) return json({ error: "Draw the landmark first" }, 400);
    const row: any = {
      site_id: site.id,
      name: String(b.name || "").trim().slice(0, 80) || "Landmark",
      description: String(b.description || "").slice(0, 1000),
      kind: b.kind === "ridge" ? "ridge" : "structure",
      path, detail: cleanPath(b.detail) || null,
      city: String(site.city || "").toLowerCase().replace(/\s+/g, "-") || null,
      areas: Array.isArray(b.areas) ? b.areas.map((s: any) => String(s).slice(0, 80)).filter(Boolean).slice(0, 60) : [],
      pos: Math.max(0, Math.min(100, Math.round(Number(b.pos) || 0))),
      size: Math.max(50, Math.min(160, Math.round(Number(b.size) || 100))),
      approved: !!b.approved,
    };
    const q = b.id ? db.from("banner_landmarks").update(row).eq("id", String(b.id)).eq("site_id", site.id) : db.from("banner_landmarks").insert(row);
    const { data, error } = await q.select(COLS).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    return json({ landmark: data });
  }

  if (b.action === "draw") {
    const name = String(b.name || "").trim().slice(0, 80);
    const desc = String(b.description || "").trim().slice(0, 1000);
    if (!name && !desc) return json({ error: "Give the landmark a name and a short description" }, 400);
    const kind = b.kind === "ridge" ? "ridge" : "structure";
    const key = pick("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
    const box = kind === "ridge"
      ? `It is a MOUNTAIN / SKYLINE: draw its outline as seen from town in a box 0..400 wide and 0..100 tall (y grows downward). The path starts at "M0 100", traces the ridge line left to right with the real peaks and saddles in their real proportions (the highest point near y=5), ends at "L400 100" and closes with Z. The DETAIL path is snow caps on the upper peaks (shapes that sit inside the outline, ragged lower edges), and if it is a ski hill, a few ski runs as thin light strips running down the slopes, inside the outline.`
      : `It is a BUILDING or STRUCTURE: draw its front elevation silhouette in a box 0..100 wide and 0..100 tall (y grows downward), standing on y=100 and filling most of the height, centred around x=50. Keep the shapes that make it recognisable (towers, roof shape, cupola, spire, arches, flag pole) and simplify everything else. The DETAIL path is the light parts drawn on top: windows, door, trim bands, a clock face, all inside the outline.`;
    const prompt = [
      `You draw simple, recognisable flat silhouettes of real landmarks for illustrated website banners in British Columbia, Canada.`,
      `Landmark: ${name || "(unnamed)"}${site.city ? `, ${String(site.city)}` : ""}.`,
      desc ? `The agent's description: ${desc}` : "",
      b.image ? `A photo of it is attached. Trace its real proportions and distinctive features from the photo.` : "",
      box,
      `Use only M, L, H, V, Q, C and Z commands with absolute coordinates rounded to whole numbers, 20 to 120 points in the outline. Several sub-paths are fine. No transforms.`,
      `Return only JSON, no other text: {"path": "...", "detail": "..."}`,
    ].filter(Boolean).join("\n\n");
    const content: any[] = [];
    const img = String(b.image || "");
    const m = img.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (m && m[2].length < 6_000_000) content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
    content.push({ type: "text", text: prompt });
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 4000, messages: [{ role: "user", content }] }),
    }).catch(() => null);
    const o: any = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) { try { await logAi({ user: me, site_id: site.id, kind: "landmark-draw", model: o.model, usage: o.usage }); } catch {} }
    if (!r || !r.ok) return json({ error: o?.error?.message || "The drawing did not come back. Try again." }, 502);
    const text = (o.content || []).map((x: any) => x.text || "").join("").trim();
    let d: any = null;
    try { d = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const mm = text.match(/\{[\s\S]*\}/); try { d = mm ? JSON.parse(mm[0]) : null; } catch {} }
    const path = cleanPath(d?.path);
    if (!path) return json({ error: "The drawing came back in the wrong shape. Try again." }, 502);
    return json({ kind, path, detail: cleanPath(d?.detail) || "" });
  }

  return json({ error: "Unknown action" }, 400);
};