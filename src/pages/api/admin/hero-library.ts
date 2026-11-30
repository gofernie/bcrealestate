// hero-tick-v1: per-market library of hero photos; the ticked ones are saved separately as the rotation
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

function clean(raw: unknown) {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [city, list] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    const key = String(city).toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 60);
    if (!key || !Array.isArray(list)) continue;
    const urls = [...new Set(list.map((u) => String(u || "").trim()).filter((u) => /^https:\/\/\S+$/i.test(u) && u.length < 1000))].slice(0, 60);
    if (urls.length) out[key] = urls;
  }
  return out;
}

export const GET: APIRoute = async ({ url }) => {
  const siteId = String(url.searchParams.get("siteId") || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { data, error } = await supabase.from("sites").select("hero_library_by_city").eq("id", siteId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, library: data?.hero_library_by_city || {} });
};

export const POST: APIRoute = async ({ request, url }) => {
  const body: any = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId || url.searchParams.get("siteId") || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const library = clean(body?.library);
  const { error } = await supabase.from("sites").update({ hero_library_by_city: library }).eq("id", siteId);
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, library });
};