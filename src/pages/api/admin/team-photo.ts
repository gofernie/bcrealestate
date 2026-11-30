// team-tab-v1: upload a team member headshot; returns its public URL (saved when the team is saved)
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const BUCKET = "public-images";
const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const form = await request.formData();
    const siteId = String(form.get("siteId") || url.searchParams.get("siteId") || "").trim();
    const file = form.get("file");
    if (!siteId || !(file instanceof File)) return json({ ok: false, error: "Missing site or file." }, 400);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return json({ ok: false, error: "Use a JPG, PNG or WebP image." }, 400);
    if (file.size > 8 * 1024 * 1024) return json({ ok: false, error: "Image is over 8 MB." }, 400);
    const { data: site } = await supabase.from("sites").select("id").eq("id", siteId).maybeSingle();
    if (!site) return json({ ok: false, error: "Site not found." }, 404);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `team/${siteId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) return json({ ok: false, error: error.message }, 500);
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return json({ ok: true, url: data.publicUrl });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Could not upload photo." }, 500);
  }
};