// directory-homes-v1: the homes for sale on a directory page, worked out from where the place is. The public page and the
// admin preview both use this, so what the agent sees while editing is what visitors get.
//  1. Homes at the place itself: its own address when it has a street number, plus any extra addresses given.
//  2. Otherwise the closest ones to the pin, whatever town they're filed under (Lantzville beaches count Nanaimo homes too).
import { listingAddress, matchStrength } from "./placeMatch";

export const NEAR_KM = 2;
export const NEAR_MAX = 6;
type Place = { address?: string; matchAddresses?: string[]; lat?: number | null; lng?: number | null };

/** "1950 Estevan Rd, Nanaimo" -> "1950 Estevan Rd". A street name alone would match every home on it, so it doesn't count. */
const ownAddress = (a: unknown) => { const s = String(a || "").split(",")[0].trim(); return /^#?\d+[a-z]?\s+\S/i.test(s) ? s : ""; };

export async function directoryHomes(db: any, city: string, e: Place, cols = "*", near = true): Promise<{ here: boolean; homes: any[]; km: Record<string, number> }> {
  const extra = (e.matchAddresses || []).filter(Boolean), own = ownAddress(e.address), wanted = [...extra, own].filter(Boolean);
  if (wanted.length) {
    const keys = [...new Set([city, city.replace(/-/g, " "), ...(city === "nanaimo" ? ["lantzville"] : [])])];
    const { data, error } = await db.from("listing_rows").select(cols).eq("status", "A").in("normalized_city", keys).order("listed_at", { ascending: false }).limit(1000);
    if (error) console.error("[directory] homes failed:", error.message);
    const homes = (data || []).filter((l: any) => matchStrength(listingAddress(l), wanted) > 0);
    if (homes.length || extra.length) return { here: true, homes, km: {} };
  }
  const lat = Number(e.lat), lng = Number(e.lng);
  if (!near || e.lat == null || e.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return { here: false, homes: [], km: {} };
  const r = Math.PI / 180, dLat = NEAR_KM / 111, dLng = NEAR_KM / (111 * Math.cos(lat * r));
  const { data, error } = await db.from("listing_rows").select(cols).eq("status", "A").gte("lat", lat - dLat).lte("lat", lat + dLat).gte("lng", lng - dLng).lte("lng", lng + dLng).limit(1000);
  if (error) console.error("[directory] homes failed:", error.message);
  const dist = (l: any) => { const a = Math.sin(((l.lat - lat) * r) / 2) ** 2 + Math.cos(lat * r) * Math.cos(l.lat * r) * Math.sin(((l.lng - lng) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };
  const best = (data || []).map((l: any) => ({ l, d: dist(l) })).filter((x: any) => x.d <= NEAR_KM).sort((a: any, b: any) => a.d - b.d).slice(0, NEAR_MAX);
  return { here: false, homes: best.map((x: any) => x.l), km: Object.fromEntries(best.map((x: any) => [String(x.l.id), x.d])) };
}
