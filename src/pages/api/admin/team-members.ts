// team-tab-v1: load/save sites.team_members (admin route; middleware guards /api/admin/)
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const s = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);

function clean(raw: unknown) {
  const out = (Array.isArray(raw) ? raw : []).map((m: any) => {
    const photo = s(m?.photo, 1000);
    const cut = s(m?.photo_cutout, 1000);
    const row: Record<string, unknown> = {
      name: s(m?.name, 120),
      role: m?.role === "lead" ? "lead" : "member",
      title: s(m?.title, 120),
      photo: /^https?:\/\//i.test(photo) ? photo : "",
      phone: s(m?.phone, 40),
      email: s(m?.email, 200),
      bio: s(m?.bio, 4000),
      mls_agent_id: s(m?.mls_agent_id, 60),
      photo_cutout: /^https?:\/\//i.test(cut) ? cut : "",
      photo_style: m?.photo_style === "cutout" ? "cutout" : "",
    };
    if (s(m?.slug)) row.slug = s(m.slug, 120);
    if (m?.active === false) row.active = false;
    return row;
  }).filter((m) => m.name).slice(0, 25);
  let hasLead = false;
  for (const m of out) { if (m.role === "lead") { if (hasLead) m.role = "member"; hasLead = true; } }
  return out.map((m) => Object.fromEntries(Object.entries(m).filter(([k, v]) => v !== "" || k === "name")));
}

export const GET: APIRoute = async ({ url }) => {
  const siteId = s(url.searchParams.get("siteId"));
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { data, error } = await supabase.from("sites").select("team_members").eq("id", siteId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, members: Array.isArray(data?.team_members) ? data.team_members : [] });
};

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const body = await request.json().catch(() => ({}));
    const siteId = s(body?.siteId || url.searchParams.get("siteId"));
    if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
    const members = clean(body?.members);
    const { error } = await supabase.from("sites").update({ team_members: members }).eq("id", siteId);
    if (error) return json({ ok: false, error: error.message }, 500);
    return json({ ok: true, members });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Could not save team." }, 500);
  }
};