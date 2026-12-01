import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const gate = async (cookies: any, siteId: string) => {
  const me = await getAdminUser(cookies);
  if (!me) return { error: json({ error: "Not signed in" }, 401) };
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return { error: json({ error: "Missing site" }, 400) };
  const sb = db();
  const allowed = await allowedSiteIds(sb, me);
  if (allowed && !allowed.includes(siteId)) return { error: json({ error: "Not found" }, 404) };
  return { sb, me };
};
const missing = (e: any) => json({ error: /social_videos/.test(String(e?.message || "")) ? "Run the social_videos SQL in Supabase first." : "Database error" }, 500);

export const GET: APIRoute = async ({ url, cookies }) => {
  const siteId = String(url.searchParams.get("site_id") || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const { data, error } = await g.sb.from("social_videos").select("id, name, config, updated_at").eq("site_id", siteId).order("updated_at", { ascending: false }).limit(100);
  if (error) return missing(error);
  return json({ videos: data || [] });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  let body: any = {};
  try { body = await request.json(); } catch {}
  const siteId = String(body.site_id || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const name = String(body.name || "").trim().slice(0, 80) || "Market update";
  const config = body.config && typeof body.config === "object" ? body.config : {};
  if (JSON.stringify(config).length > 50000) return json({ error: "Too large" }, 400);
  const id = /^[0-9a-f-]{36}$/i.test(String(body.id || "")) ? String(body.id) : "";
  if (id) {
    const { error } = await g.sb.from("social_videos").update({ name, config, updated_at: new Date().toISOString() }).eq("id", id).eq("site_id", siteId);
    if (error) return missing(error);
    return json({ id });
  }
  const { data, error } = await g.sb.from("social_videos").insert({ site_id: siteId, name, config, created_by: g.me?.user?.id || null }).select("id").single();
  if (error) return missing(error);
  return json({ id: data.id });
};

export const DELETE: APIRoute = async ({ url, cookies }) => {
  const siteId = String(url.searchParams.get("site_id") || ""), id = String(url.searchParams.get("id") || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, 400);
  const { error } = await g.sb.from("social_videos").delete().eq("id", id).eq("site_id", siteId);
  if (error) return missing(error);
  return json({ ok: true });
};