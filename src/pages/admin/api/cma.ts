// cma-v1: agent-only CMA endpoint. /admin/api/* needs a login (middleware admin-api-guard-v1).
import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog";
import { xposurePhotos, xposureCandidates, findSubject, runCma, cityAreas, familyOf, valueSince, backtest, imgUrl, blindValue, suggestAddresses, compareMethods, type Subject } from "../../../lib/cma";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const n = (v: string | null) => { const x = Number(String(v ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(x) && x > 0 ? x : null; };

import { readCondition } from "../../../lib/cmaVision"; // cma-vision-v1 (moved to lib for /api/report-photoread)

// cma-dropphotos-v1: photo read from photos the agent saved from Matrix (sent as resized data URLs)
export const POST: APIRoute = async ({ request, locals }) => {
  if (!(locals as any).adminAccess) return json({ error: "Not signed in" }, 401);
  const b: any = await request.json().catch(() => ({}));
  const mls = String(b.mls || "").replace(/[^A-Za-z0-9]/g, "");
  const images = Array.isArray(b.images) ? b.images.filter((x: any) => typeof x === "string" && x.length < 2_500_000).slice(0, 15) : [];
  if (!images.length) return json({ error: "No photos received." }, 400);
  try { return json(await readCondition(mls || "upload", (locals as any).adminAccess, true, images)); }
  catch (e: any) { console.error("cma photo upload read", e); return json({ error: "Photo read failed." }, 500); }
};

export const GET: APIRoute = async ({ url, locals }) => {
  if (!(locals as any).adminAccess) return json({ error: "Not signed in" }, 401);
  const p = url.searchParams;
  const city = String(p.get("city") || "nanaimo").toLowerCase().replace(/[^a-z -]/g, "").trim() || "nanaimo";
  try {
    if (p.get("areas")) return json({ areas: await cityAreas(city) });
    if (p.get("suggest") != null) return json({ items: await suggestAddresses(city, String(p.get("suggest") || "")) }); /* cma-suggest-v1 */
    if (p.get("photoread")) return json(await readCondition(String(p.get("photoread")).replace(/[^A-Za-z0-9]/g, ""), (locals as any).adminAccess, !!p.get("fresh"))); /* cma-vision-v1 */
    if (p.get("blind1")) return json(await blindValue(city, String(p.get("blind1")).replace(/[^A-Za-z0-9]/g, ""))); /* cma-blind-v1 */
    if (p.get("compare")) return json(await compareMethods(city, familyOf(p.get("compare")), Math.min(365, Number(p.get("days")) || 90))); /* cma-compare-v1 */
    if (p.get("backtest")) return json(await backtest(city, familyOf(p.get("backtest")), Math.min(365, Number(p.get("days")) || 90), !!p.get("rows"), !!p.get("blind"))); /* cma-backtest-v1 */
    if (p.get("photos")) { /* cma-photos-v1: agent-only sold photo viewer */
      const { createClient } = await import("@supabase/supabase-js");
      const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
      const mls = String(p.get("photos")).replace(/[^A-Za-z0-9]/g, "");
      const [{ data }, { data: bl }, { data: rooms }] = await Promise.all([
        sb.from("listing_rows").select("mls_number, address, image_url, images, description, beds, baths, sqft, year_built, lot_size_sqft, lot_size_acres, price, status, listing_brokerage, property_type, normalized_type, building_name, waterfront, waterfront_type, ocean_view, view_type, video_url, realtor_ca_url, listed_at, normalized_area, lat, lng").eq("mls_number", mls).limit(5),
        sb.from("board_listings").select("original_price, list_price, list_date, last_price_change, off_date, last_status").eq("mls_number", mls).limit(1),
        sb.from("listing_rooms").select("room_label, level, length, width").eq("listing_id", mls).limit(80),
      ]);
      const r: any = (data || []).sort((a: any, b: any) => (Array.isArray(b.images) ? b.images.length : 0) - (Array.isArray(a.images) ? a.images.length : 0))[0];
      if (!r) { /* sold-photos-v1: sale that never passed through the active feed: use the cached sale and its photos */
        const { data: sl } = await sb.from("sold_listings").select("mls_number, address, images, image_url, description, beds, baths, sqft, year_built, lot_size_sqft, list_price, normalized_area, raw_area, lat, lng, list_date").eq("mls_number", mls).limit(1);
        const x: any = sl?.[0];
        if (!x) { /* cma-fe-v3: Xposure sale (Fernie) kept only in cma_sales */
          const { data: cs } = await sb.from("cma_sales").select("mls_no, address, photo_key, image_url, public_remarks, beds, baths, fin_sqft_total, year_built, lot_size_sqft, price_list, price_original, sub_area, lat, lng, date_listed, property_sub_type, view, waterfront").eq("mls_no", mls).limit(1);
          const c: any = cs?.[0];
          if (!c) return json({ error: "No listing record for this sale." }, 404);
          let ims: string[] = c.image_url ? [c.image_url] : [];
          let verify = false; const found = await xposurePhotos(c.photo_key);
          if (found.length > 1) ims = found; else if (c.photo_key) { ims = xposureCandidates(c.photo_key); verify = true; } // server check failed: let the browser keep the photos that load
          return json({ mls: c.mls_no, address: c.address, images: ims, description: c.public_remarks || "", beds: c.beds, baths: c.baths, sqft: c.fin_sqft_total, year: c.year_built, lot: c.lot_size_sqft,
            listPrice: Number(c.price_list) || null, originalPrice: Number(c.price_original) || null, propertyType: c.property_sub_type, area: String(c.sub_area || "").replace(/^\S+\s/, ""),
            lat: Number(c.lat) || null, lng: Number(c.lng) || null, listedAt: c.date_listed || null, view: c.view || null, waterfront: c.waterfront ? "Yes" : null, rooms: [], verify });
        }
        const ims = (Array.isArray(x.images) ? x.images : x.image_url ? [x.image_url] : []).map((u: any) => imgUrl(u, "large")).filter(Boolean);
        return json({ mls: x.mls_number, address: x.address, images: ims, description: x.description, beds: x.beds, baths: x.baths, sqft: x.sqft, year: x.year_built, lot: x.lot_size_sqft, listPrice: x.list_price, area: x.normalized_area || x.raw_area, lat: Number(x.lat) || null, lng: Number(x.lng) || null, listedAt: x.list_date || null, rooms: [] });
      }
      const imgs = (Array.isArray(r.images) ? r.images : []).map((x: any) => imgUrl(typeof x === "string" ? x : x?.url || x?.src || "", "large")).filter(Boolean);
      if (!imgs.length && r.image_url) imgs.push(imgUrl(r.image_url, "large"));
      const b0: any = bl?.[0] || {};
      const lotSqft = Number(r.lot_size_sqft) || (Number(r.lot_size_acres) ? Number(r.lot_size_acres) * 43560 : null);
      return json({ mls: r.mls_number, address: r.address, images: imgs, description: r.description, beds: r.beds, baths: r.baths, sqft: r.sqft, year: r.year_built, lot: lotSqft,
        listPrice: r.price, brokerage: r.listing_brokerage, propertyType: r.normalized_type || r.property_type, building: r.building_name, area: r.normalized_area, lat: Number(r.lat) || null, lng: Number(r.lng) || null,
        waterfront: r.waterfront === true || /^(true|yes|y)$/i.test(String(r.waterfront || "")) ? (r.waterfront_type || "Yes") : null, view: r.view_type || (r.ocean_view ? "Ocean" : null),
        tour: r.video_url || null, realtorCa: r.realtor_ca_url || null, listedAt: r.listed_at || b0.list_date || null,
        originalPrice: Number(b0.original_price) || null, boardListPrice: Number(b0.list_price) || null, lastPriceChange: b0.last_price_change || null,
        rooms: (rooms || []).filter((x: any) => x.room_label).map((x: any) => ({ name: x.room_label, level: x.level, size: x.length && x.width ? `${x.length} × ${x.width}` : x.length || x.width || "" })) });
    }
    if (p.get("since")) {
      const m = String(p.get("since")).slice(0, 7), price = n(p.get("price"));
      if (!/^\d{4}-\d{2}$/.test(m) || !price) return json({ error: "Enter the purchase month and price." }, 400);
      return json(await valueSince(city, familyOf(p.get("type") || "house"), m, price));
    }

    let subject: Subject | null = null;
    if (p.get("mls") || p.get("address")) {
      const found: any = await findSubject(city, { mls: p.get("mls") || "", address: p.get("address") || "" });
      if (found.matches?.length) return json({ matches: found.matches });
      if (!found.subject && !p.get("type")) return json({ error: found.error || "Not found", nearby: found.nearby || null }, 404);
      subject = found.subject;
      // cma-addr-v2: never-listed home on a known street: use the neighbour's position and area
      if (!subject && found.nearby) subject = { family: familyOf(p.get("type")), address: String(p.get("address") || "").replace(/\b\w/g, (c) => c.toUpperCase()), lat: found.nearby.lat, lng: found.nearby.lng, area: found.nearby.area } as Subject;
    }
    // Anything typed into the form overrides what the cache has
    const type = p.get("type");
    subject = {
      ...(subject || { family: familyOf(type) }),
      ...(type ? { type, family: familyOf(type) } : {}),
      ...(p.get("area") ? { area: p.get("area") } : {}),
      ...(n(p.get("sqft")) ? { sqft: n(p.get("sqft")) } : {}),
      ...(n(p.get("beds")) ? { beds: n(p.get("beds")) } : {}),
      ...(n(p.get("year")) ? { year: n(p.get("year")) } : {}),
      ...(n(p.get("lot")) ? { lot: n(p.get("lot")) } : {}),
      ...(p.get("waterfront") ? { waterfront: p.get("waterfront") === "yes" } : {}),
    } as Subject;
    if (subject.family === "land") return json({ error: "Land and lot sales aren't in the sold cache yet (the import only pulls homes), so there are no land comps to use." }, 400);
    if (subject.family === "other") return json({ error: "Pick a property type (house, condo, townhouse, mobile or land)." }, 400);
    if (!subject.sqft) return json({ error: "Need the finished square footage.", subject }, 400);
    return json(await runCma(city, subject));
  } catch (e: any) {
    console.error("CMA failed:", e);
    return json({ error: e?.message || "CMA failed" }, 500);
  }
};
