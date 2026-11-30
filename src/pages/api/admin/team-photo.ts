// team-photo-v2: upload a team headshot (original + optional PhotoRoom cutout), or cut out a stored original
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const BUCKET = "public-images";
const SB_URL = String(import.meta.env.PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const supabase = createClient(SB_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const photoRoomKey = () => String(process.env.PHOTOROOM_API_KEY || import.meta.env.PHOTOROOM_API_KEY || "").trim();

async function makeCutout(blob: Blob, name: string): Promise<ArrayBuffer> {
  const key = photoRoomKey();
  if (!key) throw new Error("PHOTOROOM_API_KEY is not configured.");
  const fd = new FormData();
  fd.append("image_file", blob, name);
  fd.append("format", "png");
  fd.append("channels", "rgba");
  fd.append("size", "hd");
  const r = await fetch("https://sdk.photoroom.com/v1/segment", { method: "POST", headers: { "x-api-key": key }, body: fd });
  if (!r.ok) {
    const details = await r.text().catch(() => "");
    throw new Error(`Photoroom failed (${r.status}): ${details || "Unknown error"}`);
  }
  return r.arrayBuffer();
}

async function put(siteId: string, data: Blob | ArrayBuffer, ext: string, type: string, tag: string) {
  const path = `team/${siteId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${tag}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, data, { contentType: type, upsert: false });
  if (error) throw new Error(error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

async function siteExists(id: string) {
  const { data } = await supabase.from("sites").select("id").eq("id", id).maybeSingle();
  return !!data;
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const ct = request.headers.get("content-type") || "";

    // cut out an original already stored in our bucket
    if (ct.includes("application/json")) {
      const body: any = await request.json().catch(() => ({}));
      const siteId = String(body?.siteId || url.searchParams.get("siteId") || "").trim();
      const fromUrl = String(body?.fromUrl || "").trim();
      if (!siteId || !fromUrl) return json({ ok: false, error: "Missing site or photo." }, 400);
      if (!fromUrl.startsWith(`${SB_URL}/storage/v1/object/public/${BUCKET}/`)) return json({ ok: false, error: "That photo wasn't uploaded here - upload it again." }, 400);
      if (!(await siteExists(siteId))) return json({ ok: false, error: "Site not found." }, 404);
      const src = await fetch(fromUrl);
      if (!src.ok) return json({ ok: false, error: "Could not read the original photo." }, 502);
      const png = await makeCutout(await src.blob(), "photo");
      return json({ ok: true, cutout_url: await put(siteId, png, "png", "image/png", "cutout") });
    }

    // new upload
    const form = await request.formData();
    const siteId = String(form.get("siteId") || url.searchParams.get("siteId") || "").trim();
    const file = form.get("file");
    if (!siteId || !(file instanceof File)) return json({ ok: false, error: "Missing site or file." }, 400);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return json({ ok: false, error: "Use a JPG, PNG or WebP image." }, 400);
    if (file.size > 8 * 1024 * 1024) return json({ ok: false, error: "Image is over 8 MB." }, 400);
    if (!(await siteExists(siteId))) return json({ ok: false, error: "Site not found." }, 404);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const originalUrl = await put(siteId, file, ext, file.type, "original");
    let cutoutUrl = "";
    if (String(form.get("cutout") || "") === "1") {
      cutoutUrl = await put(siteId, await makeCutout(file, file.name), "png", "image/png", "cutout");
    }
    return json({ ok: true, url: originalUrl, cutout_url: cutoutUrl });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Could not process photo." }, 500);
  }
};