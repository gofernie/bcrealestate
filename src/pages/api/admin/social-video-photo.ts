import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  const fd = await request.formData().catch(() => null);
  const siteId = String(fd?.get("site_id") || "");
  const file = fd?.get("file") as File | null;
  if (!/^[0-9a-f-]{36}$/i.test(siteId) || !file) return json({ error: "Missing photo" }, 400);
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const allowed = await allowedSiteIds(sb, me);
  if (allowed && !allowed.includes(siteId)) return json({ error: "Not found" }, 404);
  const ext = EXT[file.type];
  if (!ext) return json({ error: "Use a JPG, PNG or WebP photo" }, 400);
  if (file.size > 8 * 1024 * 1024) return json({ error: "Photo is over 8 MB" }, 400);
  const path = `sites/${siteId}/social/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from("public-images").upload(path, new Uint8Array(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) return json({ error: "Upload failed: " + error.message }, 500);
  return json({ url: sb.storage.from("public-images").getPublicUrl(path).data.publicUrl });
};