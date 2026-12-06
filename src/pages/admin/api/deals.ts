// crm-deals v1: add / edit / delete a deal (buyer or seller side) with its key dates
import type { APIRoute } from "astro";
import { sbAdmin } from "../../../lib/crm";
export const prerender = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const day = (v: any) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
const txt = (v: any, n: number) => String(v || "").trim().slice(0, n) || null;

export const POST: APIRoute = async ({ request, locals }) => {
  const b: any = await request.json().catch(() => ({}));
  const siteId = String(b.site_id || ""), key = String(b.key || "");
  if (!UUID.test(siteId) || !/^[ep]:/.test(key)) return json({ ok: false, error: "Missing site or person" }, 400);
  const access: any = (locals as any).adminAccess;
  if (access && !access.isPlatformAdmin && !(access.siteIds || []).includes(siteId)) return json({ ok: false, error: "Not your site" }, 403);
  const sb = sbAdmin(), by = String(access?.userId || ""), id = String(b.id || "");
  const note = (body: string) => sb.from("crm_notes").insert({ site_id: siteId, person_key: key, body, kind: "system", created_by: by });
  try {
    if (b.action === "delete") {
      if (!UUID.test(id)) return json({ ok: false, error: "Deal not found" }, 404);
      const { error } = await sb.from("crm_deals").delete().eq("id", id).eq("site_id", siteId);
      if (error) throw error;
      return json({ ok: true });
    }
    if (b.action !== "save") return json({ ok: false, error: "Unknown action" }, 400);
    const side = b.side === "seller" ? "seller" : "buyer";
    const status = ["active", "completed", "collapsed"].includes(b.status) ? b.status : "active";
    const fields: any = {
      side, status,
      address: txt(b.address, 200),
      mls: String(b.mls || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || null,
      price: Number(String(b.price || "").replace(/[^0-9.]/g, "")) || null,
      offer_on: day(b.offer_on), subjects_on: day(b.subjects_on), completion_on: day(b.completion_on), possession_on: day(b.possession_on),
      note: txt(b.note, 500),
      updated_at: new Date().toISOString(),
    };
    let before: any = null;
    if (UUID.test(id)) {
      const { data } = await sb.from("crm_deals").select("*").eq("id", id).eq("site_id", siteId).maybeSingle();
      if (!data) return json({ ok: false, error: "Deal not found" }, 404);
      before = data;
      const { error } = await sb.from("crm_deals").update(fields).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await sb.from("crm_deals").insert({ site_id: siteId, person_key: key, ...fields });
      if (error) throw error;
      await note(`Deal added: ${side}${fields.address ? " · " + fields.address : ""}`);
    }
    if (before && before.status !== status && status !== "active") await note(`Deal ${status}${fields.address ? ": " + fields.address : ""}`);
    // A completed purchase fills in "bought" on the contact (if blank) so the home anniversary shows up later.
    if (status === "completed" && side === "buyer" && (!before || before.status !== "completed")) {
      const month = (fields.completion_on || fields.possession_on || new Date().toISOString()).slice(0, 7);
      const { data: m } = await sb.from("crm_people").select("bought_month").eq("site_id", siteId).eq("person_key", key).maybeSingle();
      if (m && !m.bought_month) await sb.from("crm_people").update({ bought_month: month, bought_price: fields.price, updated_at: new Date().toISOString() }).eq("site_id", siteId).eq("person_key", key);
      else if (!m) await sb.from("crm_people").insert({ site_id: siteId, person_key: key, bought_month: month, bought_price: fields.price });
    }
    return json({ ok: true });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Save failed" }, 500);
  }
};
