// focus-market-v1: market numbers for a specialist site (lib/siteFocus.ts).
// Small places get plain yearly numbers, never a price line: with a handful of sales a month, one odd sale moves the index 10-20%.
import { createClient } from "@supabase/supabase-js";
import { cityGroup } from "./cma";
import { memo } from "./memo";
import { currentFocus, FOCUS_TYPES, withoutFocus, type SiteFocus } from "./siteFocus";

/** Sales a month an index needs before it can be the one a specialist site leads with. */
export const MIN_SALES_A_MONTH = 15;

const slug = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const median = (xs: number[]) => { const a = xs.filter((n) => Number.isFinite(n) && n > 0).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/** The index that covers exactly this site's focus (one area or one home type), if it sells enough to trust. Otherwise null: use the city's. */
export function focusIndex(indexes: any[], sold: Record<string, any[]>, f: SiteFocus | null = currentFocus()): any | null {
  if (!f || f.waterfront || f.view || f.minAcres || f.areas.length + f.types.length !== 1) return null;
  const hit = f.types.length ? indexes.find((i) => i.prop_type && !i.area_slug && slug(i.prop_type) === f.types[0]) : indexes.find((i) => i.area_slug && slug(i.area_slug) === f.areas[0]);
  if (!hit) return null;
  const done = (sold[hit.ticker] || []).filter((p) => !p.p).slice(-12);
  return done.length === 12 && done.reduce((n, p) => n + (p.k || 0), 0) / 12 >= MIN_SALES_A_MONTH ? hit : null;
}

/** Is this ticker (an area, a home type or a nearby town) what the site is about? */
export const isFocusTicker = (i: any, f: SiteFocus | null = currentFocus()) => !!f && (
  i.area_slug ? f.areas.includes(slug(i.area_slug)) :
  i.prop_type ? f.types.includes(slug(i.prop_type)) :
  !!i.dist && f.areas.some((a) => a.endsWith(slug(i.city)))); // a town with its own ticker, e.g. LTZ for upper-lantzville

export type FocusMarket = { active: number; ask: number | null; askOf: string; fresh: number; sold: null | { n: number; price: number | null; priceOf: string; dom: number | null } };

/** Homes for sale now, and the past 12 months of sales, inside the site's focus. Aggregates only, never single sales. */
export async function focusMarket(city: string): Promise<FocusMarket | null> {
  const f = currentFocus();
  if (!f) return null;
  return memo("focus-market:" + city, 30 * 60_000, async () => {
    const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const keys = [...new Set([city, city.replace(/-/g, " ")])];
    const { data: act, error } = await sb.from("listing_rows").select("price, listed_at, normalized_type").in("normalized_city", keys).eq("status", "A").neq("property_type", "Lease").limit(1000); // the site's focus is added to this automatically
    if (error) throw error;
    const month = Date.now() - 30 * 864e5;
    const out: FocusMarket = { active: (act || []).length, ask: null, askOf: "", fresh: (act || []).filter((r: any) => Date.parse(r.listed_at) >= month).length, sold: null };
    // houses, condos and bare lots don't share a meaningful median, so a mixed site quotes its house price
    const one = f.types.length === 1 ? f.types[0] : "";
    const priced = (rows: any[]) => one ? rows : rows.filter((r) => FOCUS_TYPES.house.rows.includes(String(r.normalized_type)));
    out.askOf = one ? FOCUS_TYPES[one].noun : "houses";
    const asks = priced(act || []);
    if (asks.length >= 5) out.ask = median(asks.map((r: any) => Number(r.price)));
    if (f.waterfront || f.view) return out; // sold records don't say
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    // a site that covers every part of a neighbouring town (Upper + Lower Lantzville) also counts that town's sales with no area on file
    const { data: known } = await withoutFocus(async () => await sb.from("area_boundaries").select("area_slug").in("city", keys));
    const whole = cityGroup(city).filter((t: string) => { const parts = (known || []).map((r: any) => slug(r.area_slug)).filter((x: string) => x.endsWith("-" + slug(t))); return slug(t) !== slug(city) && parts.length > 0 && parts.every((x: string) => f.areas.includes(x)); });
    const rows: any[] = [];
    for (let a = 0; a < 6000; a += 1000) {
      let q = sb.from("sold_listings").select("sold_price, dom, normalized_type").gte("sold_date", since).gte("sold_price", 50000)
        .or(cityGroup(city).flatMap((c: string) => [`city.ilike."${c}"`, `market_city.ilike."${c}"`]).join(","))
        .not("normalized_type", "in", "(sale,other,commercial,business)");
      if (f.areas.length) q = q.or([`normalized_area.in.(${[...new Set(f.areas.flatMap((x) => [x, x.replace(/-/g, " ")]))].map((x) => `"${x}"`).join(",")})`, ...whole.flatMap((t: string) => [`city.ilike."${t}"`, `market_city.ilike."${t}"`])].join(","));
      if (f.types.length) q = q.in("normalized_type", f.types.flatMap((t) => FOCUS_TYPES[t].rows));
      else if (f.minAcres) q = q.not("normalized_type", "in", "(condo,condos,apartment,townhouse,townhouses,townhome,townhomes)");
      if (f.minAcres) q = q.gte("lot_size_sqft", Math.round(f.minAcres * 43560));
      const { data, error: e } = await q.order("mls_number").range(a, a + 999);
      if (e) { console.error("focus market sales failed", e.message); return out; }
      rows.push(...(data || []));
      if ((data || []).length < 1000) break;
    }
    const base = priced(rows);
    out.sold = {
      n: rows.length,
      price: base.length >= 8 ? median(base.map((r) => Number(r.sold_price))) : null,
      priceOf: out.askOf,
      dom: rows.length >= 8 ? median(rows.map((r) => Number(r.dom))) : null,
    };
    return out;
  });
}
