// social-posts-v1: a few homes for sale in the area a post is about, shown inside the opened post. Same listings and counting rules as the area cards.
import { createClient } from "@supabase/supabase-js";
import { collectionInventory, collectionSized, listingPhoto } from "./collections";
import { countable, inBoundary } from "./areaCardFacts";

export type SocialHome = { id: string; href: string; img: string; price: string; line: string; by: string };
export type AreaHomes = { total: number; homes: SocialHome[] };
const beds = (r: any) => [Number(r.beds) ? `${Number(r.beds)} bed` : "", Number(r.baths) ? `${Number(r.baths)} bath` : ""].filter(Boolean).join(", ");

/** Keyed by "city/area". Never throws: without homes, the post simply shows its button. */
export async function socialHomes(posts: { city: string; areaSlug: string }[], each = 3): Promise<Map<string, AreaHomes>> {
  const out = new Map<string, AreaHomes>();
  try {
    const wanted = new Map<string, Set<string>>();
    for (const p of posts) if (p.city && p.areaSlug) wanted.set(p.city, (wanted.get(p.city) || new Set()).add(p.areaSlug));
    if (!wanted.size) return out;
    const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const picks: { key: string; rows: any[] }[] = [];
    await Promise.all([...wanted].map(async ([city, slugs]) => {
      const [all, { data: bounds }] = await Promise.all([collectionInventory(city), db.from("area_boundaries").select("area_slug,polygon_geojson").in("city", [city, city.replace(/-/g, " ")]).in("area_slug", [...slugs])]);
      for (const b of bounds || []) {
        const here = countable(all.filter((r: any) => inBoundary(b.polygon_geojson, Number(r.lat ?? NaN), Number(r.lng ?? NaN))));
        const show = here.filter((r: any) => listingPhoto(r) && r.mls_number && Number(r.price) > 0);
        const key = `${city}/${b.area_slug}`, homes = show.filter((r: any) => Number(r.beds)); // homes before bare lots, newest first
        out.set(key, { total: here.length, homes: [] });
        picks.push({ key, rows: [...homes, ...show.filter((r: any) => !Number(r.beds))].slice(0, each) });
      }
    }));
    const ids = [...new Set(picks.flatMap((p) => p.rows.map((r) => r.mls_number)))];
    if (!ids.length) return out;
    // the listing brokerage has to be named wherever a listing is shown: no name, no home
    const { data: names } = await db.from("listing_rows").select("mls_number,listing_brokerage").in("mls_number", ids).eq("status", "A");
    const by = new Map((names || []).map((n: any) => [n.mls_number, String(n.listing_brokerage || "").trim()]));
    for (const p of picks) out.get(p.key)!.homes = p.rows.filter((r) => by.get(r.mls_number)).map((r) => ({
      id: String(r.mls_number), href: `/${p.key.split("/")[0]}/?listing_id=${encodeURIComponent(String(r.mls_number))}`, img: collectionSized(listingPhoto(r), 200, 150),
      price: "$" + Number(r.price).toLocaleString("en-CA"), line: [String(r.address || "").split(",")[0].trim(), beds(r)].filter(Boolean).join(" \u00B7 "), by: `Courtesy of ${by.get(r.mls_number)}`,
    }));
  } catch (e: any) { console.error("[social] homes failed:", e?.message || e); }
  return out;
}
