// press-portal v1: platform-admin actions for the press room (approve/block/reset, save quotes).
import type { APIRoute } from "astro";
import { pressDb, json, sendPressLink, siteOrigin } from "../../../lib/press";
export const prerender = false;

export const POST: APIRoute = async ({ request, url, locals }) => {
  const acc: any = (locals as any).adminAccess || {};
  if (!acc.isPlatformAdmin) return json({ ok: false, error: "Platform only" }, 403);
  const b: any = await request.json().catch(() => ({}));
  const db = pressDb();
  const id = String(b.id || "");
  if (b.action === "approve" || b.action === "resend") {
    const { data: c } = await db.from("press_contacts").select("*").eq("id", id).maybeSingle();
    if (!c) return json({ ok: false, error: "Not found" }, 404);
    const first = c.status !== "approved";
    if (first) await db.from("press_contacts").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", id);
    const sent = await sendPressLink({ ...c, status: "approved" }, siteOrigin(url), first);
    return json({ ok: true, emailed: sent.ok, dry: (sent as any).dry || false });
  }
  if (b.action === "block" || b.action === "pending") {
    await db.from("press_contacts").update({ status: b.action === "block" ? "blocked" : "pending" }).eq("id", id);
    if (b.action === "block") await db.from("press_tokens").delete().eq("contact_id", id);
    return json({ ok: true });
  }
  if (b.action === "quote") {
    const city = String(b.city || "").toLowerCase().trim().slice(0, 60);
    const quote = String(b.quote || "").trim().slice(0, 1200);
    if (!city) return json({ ok: false, error: "City required" }, 400);
    if (!quote) { await db.from("press_quotes").delete().eq("city", city); return json({ ok: true, removed: true }); }
    const { error } = await db.from("press_quotes").upsert({ city, quote, updated_at: new Date().toISOString() }, { onConflict: "city" });
    return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
