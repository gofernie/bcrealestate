// content-library-v1: saved social assets (square ads for now) for the Content dashboard. Table: social_posts.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const gate = async (cookies: any, siteId: string) => {
  const me = await getAdminUser(cookies);
  if (!me) return { error: json({ error: "Not signed in" }, 401) };
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return { error: json({ error: "Missing site" }, 400) };
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const allowed = await allowedSiteIds(sb, me);
  if (allowed && !allowed.includes(siteId)) return { error: json({ error: "Not found" }, 404) };
  return { sb, me };
};
const missing = (e: any) => json({ error: /social_posts/.test(String(e?.message || "")) ? "Run the social_posts SQL in Supabase first." : String(e?.message || "Database error") }, 500);
const KINDS = ["square", "story", "image"];

export const GET: APIRoute = async ({ url, cookies }) => {
  const siteId = String(url.searchParams.get("site_id") || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const { data, error } = await g.sb.from("social_posts").select("*").eq("site_id", siteId).order("created_at", { ascending: false }).limit(200);
  if (error) return missing(error);
  return json({ posts: data || [] });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  let b: any = {};
  try { b = await request.json(); } catch {}
  const siteId = String(b.site_id || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const image = String(b.image_url || "").trim();
  if (!/^https?:\/\//.test(image)) return json({ error: "Missing image" }, 400);
  const row = {
    site_id: siteId,
    kind: KINDS.includes(b.kind) ? b.kind : "square",
    title: String(b.title || "").slice(0, 200) || null,
    caption: String(b.caption || "").slice(0, 5000) || null,
    image_url: image,
    source_url: String(b.source_url || "").slice(0, 500) || null,
    guide_page_id: /^[0-9a-f-]{36}$/i.test(String(b.guide_page_id || "")) ? b.guide_page_id : null,
  };
  const { data, error } = await g.sb.from("social_posts").insert(row).select("id").maybeSingle();
  if (error) return missing(error);
  return json({ ok: true, id: data?.id });
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  let b: any = {};
  try { b = await request.json(); } catch {}
  const siteId = String(b.site_id || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const status = ["draft", "posted"].includes(b.status) ? b.status : "draft";
  const { error } = await g.sb.from("social_posts").update({ status, posted_at: status === "posted" ? new Date().toISOString() : null }).eq("id", String(b.id || "")).eq("site_id", siteId);
  if (error) return missing(error);
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ url, cookies }) => {
  const siteId = String(url.searchParams.get("site_id") || "");
  const g: any = await gate(cookies, siteId); if (g.error) return g.error;
  const { error } = await g.sb.from("social_posts").delete().eq("id", String(url.searchParams.get("id") || "")).eq("site_id", siteId);
  if (error) return missing(error);
  return json({ ok: true });
};
