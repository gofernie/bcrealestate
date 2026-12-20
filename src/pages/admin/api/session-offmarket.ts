// offmarket-preview-v1: details for a sold / pending / expired home on the admin lead report.
// The public listing page only serves active listings, so the report shows these from stored data instead.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { imgUrl } from "../../../lib/cma";
export const prerender = false;

const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const LABELS: Record<string, string> = { Sld: "Sold", Sc: "Pending", Pnd: "Pending", Pc: "Pending", Exp: "Expired", Ter: "Cancelled", Sus: "Suspended" };

export const GET: APIRoute = async ({ url }) => {
  try {
    const mls = String(url.searchParams.get("mls") || "").replace(/[^A-Za-z0-9]/g, "");
    if (!mls) return json({ error: "Not found" }, 404);
    const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
    const [{ data: rows }, { data: bl }, { data: sl }] = await Promise.all([
      sb.from("listing_rows").select("mls_number, address, city, image_url, images, description, beds, baths, sqft, year_built, lot_size_sqft, lot_size_acres, price, listing_brokerage, normalized_type, property_type, normalized_area, listed_at").eq("mls_number", mls).limit(5),
      sb.from("board_listings").select("original_price, list_price, list_date, off_date, last_status").eq("mls_number", mls).limit(1),
      sb.from("sold_listings").select("address, images, image_url, description, beds, baths, sqft, year_built, lot_size_sqft, list_price, sold_price, sold_date, normalized_area, raw_area, list_date").eq("mls_number", mls).limit(1),
    ]);
    const r: any = (rows || []).sort((a: any, b: any) => (Array.isArray(b.images) ? b.images.length : 0) - (Array.isArray(a.images) ? a.images.length : 0))[0] || null;
    const s: any = sl?.[0] || null;
    const b: any = bl?.[0] || {};
    if (!r && !s) return json({ error: "No details on file for this home." }, 404);
    const src: any = r || s;
    let ims: any[] = Array.isArray(src.images) ? src.images : [];
    if (typeof src.images === "string") { try { ims = JSON.parse(src.images); } catch { ims = []; } }
    const images = ims.map((x: any) => imgUrl(typeof x === "string" ? x : x?.url || x?.highRes || x?.mediumRes || "", "large")).filter(Boolean);
    if (!images.length && src.image_url) images.push(imgUrl(src.image_url, "large"));
    const lot = Number(src.lot_size_sqft) || (Number(r?.lot_size_acres) ? Number(r.lot_size_acres) * 43560 : null);
    return json({
      mls, address: src.address, city: r?.city || null, images: images.slice(0, 40), description: src.description || "",
      beds: src.beds, baths: src.baths, sqft: src.sqft, year: src.year_built, lot,
      type: r?.normalized_type || r?.property_type || null, area: r?.normalized_area || s?.normalized_area || s?.raw_area || null,
      brokerage: r?.listing_brokerage || null,
      listPrice: Number(r?.price) || Number(b.list_price) || Number(s?.list_price) || null,
      originalPrice: Number(b.original_price) || null,
      soldPrice: Number(s?.sold_price) || null,
      listDate: b.list_date || r?.listed_at || s?.list_date || null,
      offDate: s?.sold_date || b.off_date || null,
      status: LABELS[String(b.last_status || "")] || (s ? "Sold" : "Off market"),
    });
  } catch (e: any) {
    return json({ error: e?.message || "Couldn't load this home." }, 500);
  }
};
