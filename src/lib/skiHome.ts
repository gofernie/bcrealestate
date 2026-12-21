// ski-home-v1: one quiet "live by the lifts" card on the ski page - the priciest active single-family home within
// walking distance of the Fernie Alpine Resort base. Walk time is estimated from straight-line distance (x1.3 for
// roads, 80 m a minute), so it is said as "about". Cached 30 minutes per server instance.
import { createClient } from "@supabase/supabase-js";

const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = { lat: 49.4625, lng: -115.0875 }; // resort base area (lodges and lift bases)
const MAX_M = 1500; // straight-line metres from the base
const HOUSE = /^(house|houses|homes?|single[- ]?family.*|detached)$/i;

export type SkiHome = { mls: string; price: number; beds: number; baths: number; sqft: number; address: string; area: string; photo: string; brokerage: string; meters: number; walkMin: number };

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371000, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const photoUrl = (u: unknown) => { const v = String(u || "").trim(); if (!v) return ""; return /^https?:\/\//.test(v) ? v : "https://cdn.repliers.io/" + v.replace(/^\/+/, ""); };
const addressOf = (v: any) => {
  if (!v) return "";
  if (typeof v === "string" && !v.trim().startsWith("{")) return v.trim();
  try { const o = typeof v === "string" ? JSON.parse(v) : v; return [o.unitNumber ? o.unitNumber + "-" : "", [o.streetNumber, o.streetName || o.streetAddress, o.streetSuffix].filter(Boolean).join(" ")].join("").trim(); } catch { return ""; }
};

let memo: { exp: number; home: SkiHome | null } | null = null;

export async function skiHome(): Promise<SkiHome | null> {
  if (memo && memo.exp > Date.now()) return memo.home;
  const cols = "mls_number, price, beds, baths, sqft, lat, lng, image_url, address, normalized_type, property_type, normalized_area, area, listing_brokerage";
  const run = (c: string) => sb.from("listing_rows").select(c).in("normalized_city", ["fernie"]).eq("status", "A").not("lat", "is", null).range(0, 2999);
  let home: SkiHome | null = null;
  try {
    let res: any = await run(cols + ", brokerage_raw:raw->office->>brokerageName");
    if (res.error) res = await run(cols);
    if (res.error) res = await run("mls_number, price, beds, baths, sqft, lat, lng, image_url, address, normalized_type, property_type, normalized_area, area");
    const picks = (res.data || [])
      .filter((l: any) => HOUSE.test(String(l.normalized_type || l.property_type || "").trim()) && Number(l.price) > 0 && l.image_url && !/placehold/i.test(String(l.image_url)))
      .map((l: any) => ({ l, m: metres(BASE, { lat: Number(l.lat), lng: Number(l.lng) }) }))
      .filter((x: any) => Number.isFinite(x.m) && x.m <= MAX_M)
      .sort((a: any, b: any) => Number(b.l.price) - Number(a.l.price));
    const top = picks[0];
    if (top) {
      const l = top.l;
      home = {
        mls: String(l.mls_number),
        price: Number(l.price) || 0,
        beds: Number(l.beds) || 0,
        baths: Number(l.baths) || 0,
        sqft: Number(l.sqft) || 0,
        address: addressOf(l.address),
        area: String(l.normalized_area || l.area || "").replace(/\b\w/g, (c) => c.toUpperCase()),
        photo: photoUrl(l.image_url),
        brokerage: String(l.listing_brokerage || l.brokerage_raw || "").trim(),
        meters: Math.round(top.m),
        walkMin: Math.max(1, Math.round((top.m * 1.3) / 80)),
      };
    }
  } catch {}
  memo = { exp: Date.now() + 30 * 60_000, home };
  return home;
}
