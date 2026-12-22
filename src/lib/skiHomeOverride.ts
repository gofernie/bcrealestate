// ski-home-override-v1: lets the platform admin pick the ski page's "live by the lifts" home by MLS number,
// with their own kicker and headline (table ski_featured_home). Falls back to the automatic pick (skiHome)
// when nothing is set, the listing isn't found, or it's no longer active.
import { createClient } from "@supabase/supabase-js";
import type { SkiHome } from "./skiHome";

const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = { lat: 49.4625, lng: -115.0875 }; // same resort base as skiHome.ts
export type SkiHomePicked = SkiHome & { kicker?: string; headline?: string; picked?: boolean; status?: string };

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

export async function skiHomeOverride(city = "fernie") {
  const { data, error } = await sb.from("ski_featured_home").select("mls, kicker, headline").eq("city", city).maybeSingle();
  if (error || !data) return null;
  return { mls: String(data.mls || "").trim(), kicker: String(data.kicker || "").trim(), headline: String(data.headline || "").trim() };
}

export async function lookupSkiListing(mls: string, activeOnly = true): Promise<SkiHomePicked | null> {
  const id = String(mls || "").trim().replace(/\s+/g, "");
  if (!id) return null;
  const cols = "mls_number, status, price, beds, baths, sqft, lat, lng, image_url, address, normalized_area, area, listing_brokerage";
  const run = (c: string) => sb.from("listing_rows").select(c).eq("mls_number", id).limit(1);
  let res: any = await run(cols + ", brokerage_raw:raw->office->>brokerageName");
  if (res.error) res = await run(cols);
  if (res.error) res = await run("mls_number, status, price, beds, baths, sqft, lat, lng, image_url, address, normalized_area, area");
  const l = res.data?.[0];
  if (!l) return null;
  if (activeOnly && String(l.status || "") !== "A") return null;
  const m = l.lat != null && l.lng != null ? metres(BASE, { lat: Number(l.lat), lng: Number(l.lng) }) : NaN;
  const has = Number.isFinite(m);
  return {
    mls: String(l.mls_number),
    status: String(l.status || ""),
    price: Number(l.price) || 0,
    beds: Number(l.beds) || 0,
    baths: Number(l.baths) || 0,
    sqft: Number(l.sqft) || 0,
    address: addressOf(l.address),
    area: String(l.normalized_area || l.area || "").replace(/\b\w/g, (c) => c.toUpperCase()),
    photo: photoUrl(l.image_url),
    brokerage: String(l.listing_brokerage || l.brokerage_raw || "").trim(),
    meters: has ? Math.round(m) : 0,
    walkMin: has ? Math.max(1, Math.round((m * 1.3) / 80)) : 99,
  };
}

export async function skiHomePicked(auto: () => Promise<SkiHome | null>): Promise<SkiHomePicked | null> {
  let o: Awaited<ReturnType<typeof skiHomeOverride>> = null;
  try { o = await skiHomeOverride("fernie"); } catch {}
  if (o && o.mls) {
    try {
      const h = await lookupSkiListing(o.mls, true);
      if (h) return { ...h, kicker: o.kicker, headline: o.headline, picked: true };
    } catch {}
  }
  const a = await auto().catch(() => null);
  return a ? { ...a, kicker: o?.kicker || "", headline: "" } : null; // your headline only goes with your own pick
}