// agent-photo-style-v1: show the agent photo as the cutout or the original upload
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export const GET: APIRoute = async ({ url }) => {
  const siteId = String(url.searchParams.get("siteId") || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { data, error } = await supabase.from("sites").select("agent_photo_style").eq("id", siteId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, style: data?.agent_photo_style === "original" ? "original" : "cutout" });
};

export const POST: APIRoute = async ({ request, url }) => {
  const body = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId || url.searchParams.get("siteId") || "").trim();
  const style = body?.style === "original" ? "original" : "cutout";
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { error } = await supabase.from("sites").update({ agent_photo_style: style }).eq("id", siteId);
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, style });
};