// collections-lib-v1: shared helpers for collection cards (intent pages shown as photo cards with live counts).
// Used by the homepage CollectionsPreview. Same matching rules as the intent pages and /collections.
import { notReallyMobile } from "./listingKind";
import { createClient } from "@supabase/supabase-js";
import { areaTwins } from "./areaTwins";
import { focusKey } from "./siteFocus";
import { polygonRings, insidePolygon } from "./intentCounts";
import { keep55, refreshParks } from "./parkRule";

const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const memo = new Map<string, { exp: number; rows: any[] }>();

const BASE = "normalized_type, property_type, normalized_area, area, price, waterfront, waterfront_type, view_type, beds, baths, sqft, lot_size_sqft, lot_size_acres, lat, lng, has_suite, primary_on_main, year_built, image_url, mls_number, address";
const EXTRA = "single_level, has_shop, has_detached_suite, has_garden_suite, has_updated_kitchen, has_heat_pump, has_ac, has_fireplace, parking_spaces, kitchen_count, home_style, three_plus_beds_same_floor, four_plus_beds_same_floor";

/** Active listings for a city, remembered for 10 minutes per server instance. */
export async function collectionInventory(city: string): Promise<any[]> {
  const c = String(city || "").trim().toLowerCase();
  if (!c) return [];
  if (c === "nanaimo") await refreshParks(); // park-rule-v1: 55+ cards need the parks list
  const mk = focusKey() + c; // site-focus-v1
  const hit = memo.get(mk);
  if (hit && hit.exp > Date.now()) return hit.rows;
  if (c === "greater-victoria") { // gv-inventory-v1: listings are filed under the districts, never under "greater victoria"
    try {
      const { loadGreaterVictoriaData } = await import("./greaterVictoria");
      const rows = (await loadGreaterVictoriaData())?.listings || [];
      memo.set(mk, { exp: Date.now() + 10 * 60_000, rows });
      return rows;
    } catch { return []; }
  }
  const keys = Array.from(new Set([c, c.replace(/-/g, " "), ...(c.startsWith("saanich-") ? ["saanich"] : []), ...(c === "nanaimo" ? ["lantzville"] : c === "comox" ? ["courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"] /* comox-towns-v1 */ : [])])); // lantzville-in-nanaimo: same as the pages
  const run = (cols: string) => sb.from("listing_rows").select(cols).in("normalized_city", keys).eq("status", "A").neq("property_type", "Lease").order("mls_number", { ascending: false }).range(0, 9999); // newest first and always the same order, so admin can show the photo a card will use
  try {
    let r: any = await run(BASE + ", " + EXTRA);
    if (r.error) r = await run(BASE);
    const rows = (r.data || []).filter(await (await import("./saanichSplit")).saanichFilter(c, sb)); // saanich-split-v1
    memo.set(mk, { exp: Date.now() + 10 * 60_000, rows });
    return rows;
  } catch {
    return [];
  }
}

/** Published intent pages for a city (and site). Always read fresh (home-order-fresh-v1): a save clears the CDN and re-warms the
    home page at once, so remembering the old rows here put the old order back into the CDN for up to 12 hours. */
export async function collectionPages(city: string, siteId?: string | null): Promise<any[]> {
  const c = String(city || "").trim().toLowerCase();
  if (!c) return [];
  try {
    let q = sb.from("intent_pages").select("*").eq("city", c);
    if (siteId) q = q.eq("site_id", siteId);
    const { data } = await q;
    const rows = (data || []).filter((p: any) => p && p.slug && p.is_published !== false);
    return rows;
  } catch {
    return [];
  }
}

/** Neighbourhood rows whose card should open the real area page: page id -> area slug. area-twin-v1 */
export const collectionAreaTwins = (pages: any[]) => areaTwins(sb, pages);

const areaMemo = new Map<string, { exp: number; rows: any[] }>();
/** Neighbourhood pages for a city (slug + name), remembered for 30 minutes. collections-areas-v1 */
export async function collectionAreas(city: string): Promise<any[]> {
  const c = String(city || "").trim().toLowerCase();
  if (!c) return [];
  const mk = focusKey() + c;
  const hit = areaMemo.get(mk);
  if (hit && hit.exp > Date.now()) return hit.rows;
  try {
    const { data } = await sb.from("area_boundaries").select("area_slug, area_name").in("city", [c, c.replace(/-/g, " ")]);
    const rows = (data || []).filter((r: any) => r && r.area_slug && r.area_name);
    areaMemo.set(mk, { exp: Date.now() + 30 * 60_000, rows });
    return rows;
  } catch {
    return [];
  }
}

const norm = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const num = (v: unknown) => Number(v || 0) || 0;
const typeIs = (l: any, want: string) => {
  const a = norm(l.normalized_type || l.property_type);
  if (want === "mobile") return /^(mobile|mobiles|mobile-homes?|manufactured(-homes?)?)$/.test(a) && !notReallyMobile(l.mls_number, l.address); // same rule as the pages
  if (want === "house") return ["house", "homes", "houses"].includes(a);
  if (want === "townhouse") return ["townhouse", "townhouses", "townhome", "townhomes"].includes(a);
  if (want === "land") return ["land", "lot", "lots"].includes(a);
  return a === want;
};
const has = (list: any[], k: string) => list.some((l) => k in l);

/** "17 townhomes", "18 lots", "6 listings": names the home type when every listing in the card is that type. collections-count-type-v1 */
export function collectionCount(listings: any[]): string {
  const NAMES: [string, string, string][] = [["house", "house", "houses"], ["townhouse", "townhome", "townhomes"], ["mobile", "mobile home", "mobile homes"], ["land", "lot", "lots"], ["condo", "condo", "condos"], ["apartment", "condo", "condos"]];
  const nameOf = (l: any) => NAMES.find(([want]) => typeIs(l, want));
  const first = listings.length ? nameOf(listings[0]) : undefined;
  const same = first && listings.every((l) => nameOf(l)?.[2] === first[2]);
  const [one, many] = same ? [first[1], first[2]] : ["listing", "listings"];
  return listings.length.toLocaleString() + " " + (listings.length === 1 ? one : many);
}

/** The listings an intent page shows. */
export function collectionMatches(p: any, inventory: any[]): any[] {
  let m = [...(inventory || [])];
  const types = String(p.property_type || "").split(",").map(norm).filter(Boolean);
  if (types.length) m = m.filter((l) => types.some((t) => typeIs(l, t)));
  m = keep55(p, m); // park-rule-v1
  if (p.area) m = m.filter((l) => norm(l.normalized_area || l.area) === norm(p.area));
  const rings = polygonRings(p.polygon_geojson);
  if (rings.length) m = m.filter((l) => insidePolygon(l, rings));
  const sig = (p.slug || "") + " " + (p.hero_heading || "") + " " + (p.seo_heading || "");
  const view = String(p.view_type || "").trim().toLowerCase() || (/ocean\s+view/i.test(sig) ? "ocean" : "");
  if (view) m = m.filter((l) => { const v = String(l.view_type || "").toLowerCase(); return view === "ocean" ? /\bocean\b/.test(v) : v.includes(view); });
  const wf = String(p.waterfront_type || "").trim().toLowerCase() || (/lakefront/i.test(sig) ? "lakefront" : "");
  if (wf) m = m.filter((l) => String(l.waterfront_type || "").trim().toLowerCase() === wf);
  else if (p.requires_waterfront === true) m = m.filter((l) => ["true", "yes", "y", "1"].includes(String(l.waterfront ?? "").trim().toLowerCase()));
  if (p.requires_suite === true) m = m.filter((l) => l.has_suite === true);
  if (p.primary_on_main === true) m = m.filter((l) => l.primary_on_main === true);
  const flags: [string, string][] = [["requires_single_level", "single_level"], ["requires_shop", "has_shop"], ["requires_detached_suite", "has_detached_suite"], ["requires_garden_suite", "has_garden_suite"], ["requires_updated_kitchen", "has_updated_kitchen"], ["requires_heat_pump", "has_heat_pump"], ["requires_ac", "has_ac"], ["requires_fireplace", "has_fireplace"], ["three_plus_beds_same_floor", "three_plus_beds_same_floor"], ["four_plus_beds_same_floor", "four_plus_beds_same_floor"]];
  for (const [pk, lk] of flags) if (p[pk] === true && has(m, lk)) m = m.filter((l) => l[lk] === true);
  if (p.requires_inhome_suite === true) m = m.filter((l) => l.has_suite === true && l.has_detached_suite !== true);
  if (num(p.min_kitchens) > 1 && has(m, "kitchen_count")) m = m.filter((l) => num(l.kitchen_count) >= num(p.min_kitchens));
  if (num(p.min_parking) > 0 && has(m, "parking_spaces")) m = m.filter((l) => num(l.parking_spaces) >= num(p.min_parking));
  if (Array.isArray(p.home_styles) && p.home_styles.length && has(m, "home_style")) m = m.filter((l) => p.home_styles.includes(l.home_style));
  const lot = (l: any) => num(l.lot_size_sqft) || num(l.lot_size_acres) * 43560;
  if (num(p.price_min)) m = m.filter((l) => num(l.price) >= num(p.price_min));
  if (num(p.price_max)) m = m.filter((l) => num(l.price) <= num(p.price_max));
  if (num(p.beds_min)) m = m.filter((l) => (num(p.beds_min) >= 4 ? num(l.beds) >= num(p.beds_min) : num(l.beds) === num(p.beds_min))); // same as the page: 1 to 3 is exact
  if (num(p.baths_min)) m = m.filter((l) => num(l.baths) >= num(p.baths_min));
  if (num(p.min_sqft)) m = m.filter((l) => num(l.sqft) >= num(p.min_sqft));
  if (num(p.min_lot_sqft)) m = m.filter((l) => lot(l) >= num(p.min_lot_sqft));
  if (num(p.min_year)) m = m.filter((l) => num(l.year_built) >= num(p.min_year));
  return m;
}

export const collectionMoney = (n: number) => (n >= 1000000 ? "$" + Number((n * 0.000001).toFixed(n >= 10000000 ? 0 : 2)) + "M" : "$" + Math.round(n * 0.001) + "K");

export function collectionTitle(p: any, cityLabel: string): string {
  const raw = String(p.card_title || p.nav_label || String(p.hero_heading || "").split("|")[0] || p.seo_heading || String(p.slug || "").replace(/-/g, " ")).replace(/\s+/g, " ").trim();
  const esc = cityLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const t = raw.replace(new RegExp("^" + esc + "\\s+(?!&|and\\b)", "i"), "");
  const out = t || raw;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** A modern-house stock photo that is some pages' hero. Wrong on a mobile home card, so a real listing is shown instead. */
export const wrongForMobile = (p: any, url: string) => String(p?.property_type || "").toLowerCase() === "mobile" && url.includes("/fce06a30-9101-40ee-012b-7a8c90fefb00/");

export const collectionPhotoUrl = (u: unknown) => { const v = String(u || "").trim(); if (!v) return ""; if (/^https?:\/\//.test(v)) return v; return "https://cdn.repliers.io/" + v.replace(/^\/+/, ""); };

/** card-choice-v1: how a page's card picks its listing photo when it has none of its own. Nothing saved = the newest listing.
    Kept in hero_photos as page_key "card:<page id>": [{ mode: "daily" }] or [{ mls }]. Read fresh, like the pages themselves. */
export type CardChoice = { mode: "daily" | "pick"; mls: string };
export async function cardChoices(siteId?: string | null): Promise<Map<string, CardChoice>> {
  const out = new Map<string, CardChoice>();
  if (!siteId) return out;
  try {
    const { data } = await sb.from("hero_photos").select("page_key, photos").eq("site_id", siteId).like("page_key", "card:%");
    for (const r of (data || []) as any[]) {
      const c = Array.isArray(r.photos) ? r.photos[0] : null;
      if (c?.mode === "daily") out.set(String(r.page_key).slice(5), { mode: "daily", mls: "" });
      else if (c?.mls) out.set(String(r.page_key).slice(5), { mode: "pick", mls: String(c.mls) });
    }
  } catch (e) { console.error("[card-choice]", e); }
  return out;
}
export const listingPhoto = (l: any) => { const u = collectionPhotoUrl(l?.image_url); return /placehold/i.test(u) ? "" : u; };
/** The listing chosen for a card: the picked home while it is for sale, or today's turn. Null = use the newest listing. */
export function chosenListing(choice: CardChoice | undefined, matches: any[]): any | null {
  if (!choice) return null;
  const withPhoto = matches.filter(listingPhoto);
  if (choice.mode === "pick") return withPhoto.find((l) => String(l.mls_number) === choice.mls) || null;
  if (!withPhoto.length) return null;
  const day = Math.floor(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver" }).format(new Date())) / 864e5); // turns over at midnight, BC time
  return [...withPhoto].sort((a, b) => String(a.mls_number).localeCompare(String(b.mls_number)))[day % withPhoto.length];
}

/** card-preview-v1: the listing whose photo a page's home page card uses when the page has no photo of its own.
    Same steps as CollectionsPreview: cards in home page order, and no two share a photo. */
export async function cardListing(page: any, city: string, siteId: string): Promise<any | null> {
  const inventory = await collectionInventory(city), photoOf = listingPhoto, choices = await cardChoices(siteId);
  const mine = chosenListing(choices.get(String(page.id)), collectionMatches(page, inventory)); if (mine) return { ...mine, photo: photoOf(mine) };
  const cards = (await collectionPages(city, siteId)).map((p) => { const own = collectionPhotoUrl(p.card_image_url || p.hero_image_url); const m = collectionMatches(p, inventory); return { p, m, photo: (wrongForMobile(p, own) ? "" : own) || listingPhoto(chosenListing(choices.get(String(p.id)), m)), rank: Number(p.featured_rank) || 0 }; }).filter((c) => c.m.length);
  const pinned = cards.filter((c) => c.rank > 0).sort((a, b) => a.rank - b.rank);
  const row = pinned.length ? pinned : [...cards].sort((a, b) => b.m.length - a.m.length);
  const used = new Set(row.slice(0, 8).map((c) => c.photo).filter(Boolean));
  for (const c of row.slice(0, 8)) {
    if (c.photo) continue;
    const l = c.m.find((x) => photoOf(x) && !used.has(photoOf(x))) || (pinned.length ? c.m.find(photoOf) : null);
    if (!l) continue;
    if (c.p.id === page.id) return { ...l, photo: photoOf(l) };
    used.add(photoOf(l));
  }
  const l = collectionMatches(page, inventory).find(photoOf); // not on the home page now: the first one it would use
  return l ? { ...l, photo: photoOf(l) } : null;
}

/** A photo URL sized through Netlify's image CDN (only for hosts netlify.toml allows; not on the dev server). */
export const collectionSized = (u: string, w: number, h: number) =>
  !import.meta.env.DEV && /^https:\/\/(cdn\.repliers\.io|[a-z0-9-]+\.supabase\.co)\//.test(u) ? "/.netlify/images?url=" + encodeURIComponent(u) + "&w=" + w + "&h=" + h + "&fit=cover&fm=webp&q=64"
    : /^https:\/\/cdn\.repliers\.io\//.test(u) && !/[?&]class=/.test(u) ? u + (u.indexOf("?") > -1 ? "&" : "?") + "class=medium" : u; // dev server: ask Repliers for a smaller copy

/** collections-nomoire-v1: a srcset so each card gets a photo close to its real size. The browser shrinking a big photo
 * itself is what makes railings and siding shimmer (moire). */
export const collectionSrcset = (u: string, ratio = 2 / 3) =>
  !import.meta.env.DEV && /^https:\/\/(cdn\.repliers\.io|[a-z0-9-]+\.supabase\.co)\//.test(u) ? [360, 520, 720, 960].map((w) => collectionSized(u, w, Math.round(w * ratio)) + " " + w + "w").join(", ") : undefined;


// collections-strip-v2: a page's own strip picks (collection_strips table). Ordered intent_pages ids; [] = use the default.
const stripMemo = new Map<string, { exp: number; ids: string[] }>();
export async function collectionStripFor(siteId: string, pageKey: string): Promise<string[]> {
  const k = siteId + "|" + pageKey;
  const hit = stripMemo.get(k);
  if (hit && hit.exp > Date.now()) return hit.ids;
  let ids: string[] = [];
  try {
    const { data, error } = await sb.from("collection_strips").select("picks").eq("site_id", siteId).eq("page_key", pageKey).maybeSingle();
    if (!error && Array.isArray(data?.picks)) ids = data!.picks.map((x: any) => String(x)).filter(Boolean);
  } catch {}
  stripMemo.set(k, { exp: Date.now() + 5 * 60_000, ids });
  return ids;
}
