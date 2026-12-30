// directory-v1: Nanaimo's mobile home parks live in the database (/admin/directory). Everything that uses the parks reads
// the shared `mobileHomeParks` array, so this refreshes that array in place. If the database can't be reached, or the parks
// haven't been moved in yet, the list written in data/mobileHomeParks.ts is used.
import { createClient } from "@supabase/supabase-js";
import { mobileHomeParks, type MobileHomePark } from "../data/mobileHomeParks";
import { listingAddress, matchStrength } from "./placeMatch";

let at = 0;
let pending: Promise<void> | null = null;
const CATS = ["55-plus", "adult", "family"], PETS = ["allowed", "approval", "restricted", "none"];

async function load() {
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.from("directory_entries").select("*, directories!inner(kind, status, city)").eq("directories.kind", "parks").eq("directories.city", "nanaimo").eq("directories.status", "published").eq("status", "published").order("name");
  if (error) { if (!/does not exist|schema cache|relationship/i.test(error.message || "")) console.error("[parks] load failed:", error.message); return; }
  if (!data?.length) return;
  const next = data.map((r: any): MobileHomePark => {
    const x = r.extra || {};
    return {
      name: r.name, slug: r.slug, address: r.address || "", city: "Nanaimo", lat: r.lat, lng: r.lng,
      age: x.age || "Age restriction not confirmed", category: CATS.includes(x.category) ? x.category : "family",
      pets: x.pets || "Not confirmed", petType: PETS.includes(x.petType) ? x.petType : "restricted",
      description: r.summary || "", features: r.highlights || [],
      ...(r.my_take ? { about: String(r.my_take).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) } : {}),
      ...(r.match_addresses?.length ? { matchAddresses: r.match_addresses } : {}),
      padIncludes: x.padIncludes || "", rentals: x.rentals || "", parking: x.parking || "", amenities: x.amenities || "", nearby: Array.isArray(x.nearby) ? x.nearby : [], confirm: Array.isArray(x.confirm) ? x.confirm : [], // park-questions-v1
      ...(r.photo ? { photo: r.photo, photoCredit: r.photo_credit || "" } : {}),
    };
  });
  mobileHomeParks.splice(0, mobileHomeParks.length, ...next);
}

export async function refreshParks(maxAgeMs = 60_000) {
  if (Date.now() - at < maxAgeMs) return;
  try { await (pending ||= load().finally(() => { at = Date.now(); pending = null; })); } catch (e) { console.error("[parks] refresh failed", e); }
}

/** The park a listing is in. When two fit (a street name and a full address), the more exact one wins. */
export function parkForListing(listing: any): MobileHomePark | undefined {
  const a = listingAddress(listing);
  let best: MobileHomePark | undefined, score = 0;
  for (const p of mobileHomeParks) { const s = matchStrength(a, [p.address, ...(p.matchAddresses || [])]); if (s > score) { best = p; score = s; } }
  return best;
}
