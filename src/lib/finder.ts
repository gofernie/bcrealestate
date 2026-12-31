// home-finder-v1: "Find my home" for any site. The questions come from the site's own homes and its Specialist setting, never from its
// domain name. A mobile-homes site is asked about parks (55+, pets); every other site about type, bedrooms and must-haves, by neighbourhood.
import { createClient } from "@supabase/supabase-js";
import { mobileHomeParks } from "../data/mobileHomeParks";
import { refreshParks, parkForListing } from "./parks";
import { addressText, looksLikeLand, notReallyMobile } from "./listingKind";
import { countable, FRACTION, inBoundary } from "./areaCardFacts";
import { areaWords } from "./areaWords"; // area-words-v1
import { saanichFilter } from "./saanichSplit";
import { currentFocus, focusAllowsType, focusWords } from "./siteFocus";

const slugify = (v: any) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const title = (v: any) => String(v || "").replace(/^pq[\s-]+/i, "").replace(/[-_]+/g, " ").replace(/\s+(neighbou?rhood|area)$/i, "").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
const photoUrl = (v: any) => { const u = String(v || "").trim(); return !u || /placehold/.test(u) ? "" : /^https?:/.test(u) ? u : "https://cdn.repliers.io/" + u.replace(/^\//, ""); };

/** "parks", "areas" or "" (no finder). Every town has the neighbourhood finder except the combined Greater Victoria page. */
export function finderKind(_site: any, city: string): "parks" | "areas" | "" {
  const f = currentFocus();
  if (f?.types.length === 1 && f.types[0] === "mobile" && city === "nanaimo") return "parks"; // the parks list covers Nanaimo only
  return !city || city === "greater-victoria" ? "" : "areas";
}

type Group = { n: string; s: string; at: [number, number] | null; href?: string; sub?: string; ph?: string; age?: string; pet?: string; noDogs?: boolean; ar?: string; al?: string[] };
// one home: [group, price, photo, MLS number, address, beds, baths, brokerage, type, flags, lat, lng]
const homeRow = (l: any, g: number, t = "", flags = "") => [g, Number(l.price) || 0, photoUrl(l.image_url), String(l.mls_number || ""), addressText(l.address).split(",")[0], Number(l.beds) || 0, Number(l.baths) || 0, String(l.listing_brokerage || "").trim(), t, flags, +(Number(l.lat) || 0).toFixed(5), +(Number(l.lng) || 0).toFixed(5)];
const BASE = "mls_number, address, price, beds, baths, image_url, listing_brokerage, normalized_type, lat, lng";

async function parksFinder(db: any) {
  await refreshParks();
  // Parks sit in four clear groups up and down the highway, so the pin decides the part of town.
  const part = (lat: any) => { const n = Number(lat); return !n ? "" : n >= 49.2 ? "north" : n >= 49.155 ? "central" : n >= 49.12 ? "south" : "cedar"; };
  const groups: Group[] = mobileHomeParks.map((p: any) => ({
    n: p.name.replace(/ Manufactured Home Park$/, ""), s: p.slug, href: `/parks/${p.slug}`, at: Number(p.lat) && Number(p.lng) ? [Number(p.lat), Number(p.lng)] : null, ph: p.photo || "",
    sub: `${/not confirmed/i.test(p.age) ? "Age rule not confirmed" : p.age} · ${p.pets.replace(/\.$/, "")}`, age: p.category === "55-plus" ? "yes" : "no", pet: p.petType === "none" ? "none" : "ok", noDogs: /no dogs/i.test(p.pets), ar: part(p.lat),
  }));
  const at = new Map(groups.map((g, i) => [g.s, i]));
  const { data, error } = await db.from("listing_rows").select(BASE).eq("status", "A").in("normalized_city", ["nanaimo", "lantzville"]).eq("normalized_type", "mobile");
  if (error) throw error;
  const homes = (data || []).filter((l: any) => Number(l.price) > 0 && l.mls_number).map((l: any) => { const s = parkForListing(l)?.slug; return s && at.has(s) ? homeRow(l, at.get(s)!, "mobile") : null; }).filter(Boolean);
  const parts = [["north", "North Nanaimo"], ["central", "Central Nanaimo"], ["south", "South Nanaimo"], ["cedar", "Cedar, Cassidy and the airport"]].filter(([k]) => groups.some((g) => g.ar === k));
  return {
    kind: "parks", one: "park", many: "parks", place: "Nanaimo", rowLinks: true, groups, homes,
    note: "Rules can change. Confirm age and pet rules with the park before you make an offer.",
    empty: "Try taking off one answer. Part of town and pets narrow it down the most.",
    questions: [
      { k: "age", ui: "pills", label: "Do you want a 55+ park?", opts: [["", "Either"], ["yes", "Yes"], ["no", "No"]] },
      { k: "pet", ui: "pills", label: "Bringing a pet?", opts: [["", "No"], ["cat", "Cat"], ["dog", "Dog"], ["both", "Both"]] },
      { k: "budget", ui: "select", label: "Budget", opts: [["", "Any price"]] },
      { k: "where", ui: "select", multi: true, label: "Part of town", opts: [["", "Anywhere in Nanaimo"], ...parts] },
    ],
  };
}

const BOARD = /^(pq|cr|cv|pa|sk|co|du|isl|na)\s+/; // the board's own code in front of an area name
const areaName = (raw: string) => /^(unknown|other|none|n\/?a)$/i.test(raw) ? "" : title(raw.replace(BOARD, "").replace(/\(?town of\)?$/, "").replace(/\bvill\b/, "village").replace(/\bpnt\b/, "point").replace(/\brd\b/, "road")).replace(/'S\b/g, "'s");
const TYPES: [string, string][] = [["house", "House"], ["condo", "Condo"], ["townhouse", "Townhome"], ["mobile", "Mobile home"], ["land", "Lot or land"]];
// each must-have is a column the saved-search emails can check too (pageSearch.ts "features")
const MUSTS: [string, string, string][] = [["s", "has_suite", "Suite"], ["o", "ocean_view", "Ocean view"], ["d", "oceanfront", "Oceanfront"], ["e", "lakefront", "Lakefront"], ["l", "single_level", "One level"], ["w", "has_shop", "Shop"], ["h", "has_heat_pump", "Heat pump"], ["a", "has_ac", "Air conditioning"], ["f", "has_fireplace", "Fireplace"], ["u", "underground", "Underground parking"]];
// must-fit-v1: what makes sense to ask for each type, best first. A condo is always one level and has no suite or shop.
const MUST_FOR: Record<string, string> = { "": "sodelw", house: "sodelwhf", condo: "uodefa", townhouse: "odelfh", mobile: "whfode", land: "ode" };
const OWN = "ude"; // worked out below from the MLS boxes, not columns of their own

/** The finder's home type and must-have letters for a listing, by the same rules as the site's search. Null for a listing that isn't really that type. */
function typeAndFlags(l: any): { t: string; flags: string; land: boolean } | null {
  l.underground = /underground/i.test(String(l.parking || "")); // the MLS Parking box, never the ad (parkingField.ts)
  const water = /^(true|yes|y|1)$/i.test(String(l.waterfront ?? "")) ? String(l.waterfront_type || "").toLowerCase() : ""; // waterfront-must-v1: the MLS Waterfront box only, never the view or the ad
  l.oceanfront = water === "oceanfront"; l.lakefront = water === "lakefront";
  const nt = String(l.normalized_type || "").toLowerCase(), land = looksLikeLand(nt, l.property_type, l.address, l.description);
  const t = nt === "house" ? (land ? "land" : "house") : nt === "townhome" ? "townhouse" : land && nt !== "condo" && nt !== "townhouse" && nt !== "mobile" ? "land" : nt;
  if (t === "mobile" && notReallyMobile(l.mls_number, l.address)) return null;
  return { t, land, flags: MUSTS.filter((m) => l[m[1]] === true).map((m) => m[0]).join("") };
}

async function areasFinder(db: any, city: string, site: any) {
  const w = areaWords(site, city);
  const f = currentFocus(), cityTitle = title(city), place = focusWords(cityTitle).place;
  const keys = [...new Set(["saanich-east", "saanich-west"].includes(city) ? [city, city.replace(/-/g, " "), "saanich"]
    : city === "comox" ? ["comox", "courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"]
    : city === "nanaimo" ? ["nanaimo", "lantzville"] : [city, city.replace(/-/g, " ")])]; // same towns as the listings
  const [rows, bounds] = await Promise.all([
    db.from("listing_rows").select(`${BASE}, normalized_area, property_type, description, ${MUSTS.filter((m) => !OWN.includes(m[0])).map((m) => m[1]).join(", ")}, waterfront, waterfront_type, parking:raw->details->>parkingFeatures`).eq("status", "A").in("normalized_city", keys).limit(2000),
    db.from("area_boundaries").select("area_slug, area_name, polygon_geojson").in("city", [city, city.replace(/-/g, " ")]),
  ]);
  if (rows.error) throw rows.error;
  const areas = (bounds.data || []).map((b: any) => ({ s: slugify(b.area_slug || b.area_name), n: title(b.area_name || b.area_slug).replace(/\s*\(?Town Of\)?$/, ""), geo: b.polygon_geojson })).filter((a: any) => a.s && a.n);
  const groups: Group[] = [], at = new Map<string, number>(), pts: [number, number][][] = [];
  const groupOf = (s: string, n: string, href?: string) => { if (!at.has(s)) { at.set(s, groups.length); groups.push({ n, s, href, at: null, ar: s }); pts.push([]); } return at.get(s)!; };
  const homes: any[] = [], found: any[] = [];
  for (const l of countable((rows.data || []) as any[])) {
    l.underground = /underground/i.test(String(l.parking || "")); // the MLS Parking box, never the ad (parkingField.ts)
    const water = /^(true|yes|y|1)$/i.test(String(l.waterfront ?? "")) ? String(l.waterfront_type || "").toLowerCase() : ""; // waterfront-must-v1: the MLS Waterfront box only, never the view or the ad
    l.oceanfront = water === "oceanfront"; l.lakefront = water === "lakefront";
    if (!l.mls_number || !(Number(l.price) > 0)) continue;
    if (Number(l.price) < 500000 && FRACTION.test(String(l.description || ""))) continue; // a share of a home isn't a home at that price
    // the same type and area rules as the site's search, so an email alert finds the same homes
    const nt = String(l.normalized_type || "").toLowerCase(), land = looksLikeLand(nt, l.property_type, l.address, l.description);
    const t = nt === "house" ? (land ? "land" : "house") : nt === "townhome" ? "townhouse" : land && nt !== "condo" && nt !== "townhouse" && nt !== "mobile" ? "land" : nt;
    if (t === "mobile" && notReallyMobile(l.mls_number, l.address)) continue;
    const lat = Number(l.lat), lng = Number(l.lng), raw = String(l.normalized_area || "").trim().toLowerCase(), own = areaName(raw);
    const a = areas.find((x: any) => inBoundary(x.geo, lat, lng)) || areas.find((x: any) => x.s === slugify(raw) || x.s === slugify(own) || slugify(x.n) === slugify(own));
    if (!a && city.startsWith("saanich-")) continue; // East and West share one feed; the drawn areas say which half a home is in
    found.push({ l, t, lat, lng, raw, own: a ? "" : own, a });
  }
  // finder-all-towns-v1: where no areas are drawn, the MLS area names group the homes. The feed also files homes under building names:
  // small ones join the area of the closest home. Real areas have a board code, start with the town's name, or hold enough homes.
  const size = new Map<string, number>(), real = new Set<string>(), least = Math.min(7, Math.max(3, Math.ceil(found.length * 0.1)));
  for (const x of found) if (x.own) { const k = slugify(x.own); size.set(k, (size.get(k) || 0) + 1); if (BOARD.test(x.raw) || k === city || k.startsWith(city + "-")) real.add(k); }
  for (const [k, n] of size) if (n >= least) real.add(k);
  const spotOf = (x: any) => x.a ? groupOf(x.a.s, x.a.n, `/${city}/${x.a.s}`) : real.has(slugify(x.own)) ? groupOf(slugify(x.own), x.own) : -1;
  const sure = found.map((x) => ({ x, g: spotOf(x) })), known = sure.filter((s) => s.g >= 0 && s.x.lat && s.x.lng);
  for (const s of sure) {
    const { l, t, lat, lng, raw, own, a } = s.x; let g = s.g;
    if (g < 0) {
      let best = 9; // squared km: nothing within 3 km means it isn't in any of them
      if (own && lat && lng) for (const k of known) { const d = ((k.x.lat - lat) * 111.2) ** 2 + ((k.x.lng - lng) * 72.5) ** 2; if (d < best) { best = d; g = k.g; } }
      if (g < 0) g = groupOf("other", known.length ? `Elsewhere around ${place}` : place);
    }
    if (!a && raw && groups[g].s !== "other") (groups[g].al ||= []).includes(raw) || groups[g].al!.push(raw); // names an email alert has to match
    if (s.g >= 0 && lat && lng) pts[g].push([lat, lng]); else if (groups[g].s === "other" && lat && lng) pts[g].push([lat, lng]);
    homes.push(homeRow(l, g, t, MUSTS.filter((m) => l[m[1]] === true).map((m) => m[0]).join("")));
  }
  const mid = (v: number[]) => v.sort((x, y) => x - y)[Math.floor(v.length / 2)];
  groups.forEach((g, i) => { if (pts[i].length) g.at = [mid(pts[i].map((p) => p[0])), mid(pts[i].map((p) => p[1]))]; });
  const types = TYPES.filter(([k]) => focusAllowsType(k) && homes.some((h) => h[8] === k));
  // a must-have is only worth asking when some homes have it and some don't
  const mustFor = Object.fromEntries(Object.entries(MUST_FOR).map(([type, keys]) => {
    const of = homes.filter((h) => !type || h[8] === type);
    return [type, [...keys].filter((k) => { if (k === "o" && (f?.waterfront || f?.view)) return false; if (k === "d" || k === "e") return !f?.waterfront && homes.some((h) => h[9].includes(k)); /* waterfront is asked for every type wherever the town has any */ const n = of.filter((h) => h[9].includes(k)).length; return n >= 3 && n < of.length * 0.9; }).join("")];
  }));
  const musts = MUSTS.filter(([k]) => Object.values(mustFor).some((v) => v.includes(k)));
  const named = groups.filter((g) => g.s !== "other").sort((a, b) => a.n.localeCompare(b.n));
  const isles = named.length > 1 && named.every((g) => / Islands?$/.test(g.n)); // the Gulf Islands: "in 3 islands", not neighbourhoods
  return {
    kind: "areas", one: isles ? "island" : w.one, many: isles ? "islands" : w.many, place, noun: focusWords(cityTitle).noun, rowLinks: false, groups, homes,
    note: "", empty: "Nothing for sale fits all of that today. Try taking off one answer, or get an email when one comes up.",
    questions: [
      ...(types.length > 1 ? [{ k: "type", ui: "pills", label: "What kind of home?", opts: [["", "Any"], ...types] }] : []),
      { k: "beds", ui: "pills", label: "How many bedrooms?", opts: [["", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"], ["4", "4+"]] },
      { k: "budget", ui: "select", label: "Budget", opts: [["", "Any price"]] },
      ...(named.length > 1 ? [{ k: "where", ui: "select", multi: true, label: isles ? "Which island?" : w.own ? `Which ${w.one}?` : "Part of town", opts: [["", isles || w.own ? `Any ${isles ? "island" : w.one}` : `Anywhere in ${place}`], ...named.map((g) => [g.s, g.n])] }] : []),
      ...(musts.length ? [{ k: "must", ui: "checks", label: "Anything you must have?", by: mustFor, opts: musts.map((m) => [m[0], m[2]]) }] : []),
    ],
  };
}

// finder-next-town-v1: homes in the closest towns this site also covers, asked for only when nothing in town fits the answers.
// Straight-line distance, so the Gulf Islands are left out both ways: the water in between isn't "next door".
const NEAR_KM = 35, ISLES = ["gulf-islands"];
export async function nearbyHomes(city: string, domain: string) {
  const none = { towns: [], homes: [] };
  if (ISLES.includes(city) || city === "greater-victoria" || currentFocus()?.areas.length) return none;
  const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const keys = (c: string) => c.startsWith("saanich-") ? ["saanich", c, c.replace("-", " ")] : c === "nanaimo" ? ["nanaimo", "lantzville"] : c === "comox" ? ["comox", "courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"] : [c, c.replace(/-/g, " ")];
  const mine = keys(city), inTown = await saanichFilter(city, db);
  const [{ data: rows }, { data: own }] = await Promise.all([
    db.from("sites").select("city, primary_city, secondary_markets").in("domain", [domain, "www." + domain]),
    db.from("listing_rows").select("lat, lng").eq("status", "A").in("normalized_city", mine).not("lat", "is", null).limit(1000),
  ]);
  const served = new Set<string>();
  for (const s of (rows || []) as any[]) for (const c of [s.city, s.primary_city, ...(Array.isArray(s.secondary_markets) ? s.secondary_markets.map((m: any) => (typeof m === "string" ? m : m?.city)) : [])]) if (c) served.add(slugify(c));
  const mid = (v: number[]) => v.sort((x, y) => x - y)[Math.floor(v.length / 2)];
  const spots = ((own || []) as any[]).filter((l) => Number(l.lat) && Number(l.lng) && inTown(l));
  served.delete(city); if (!served.size || !spots.length) return none;
  const lat0 = mid(spots.map((l) => Number(l.lat))), lng0 = mid(spots.map((l) => Number(l.lng))), dLat = NEAR_KM / 111.2, dLng = dLat / Math.cos((lat0 * Math.PI) / 180);
  const kmTo = (l: any) => Math.hypot((Number(l.lat) - lat0) * 111.2, (Number(l.lng) - lng0) * 111.2 * Math.cos((lat0 * Math.PI) / 180));
  const all: any[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await db.from("listing_rows").select(`id, normalized_city, ${BASE}, property_type, description, ${MUSTS.filter((m) => !OWN.includes(m[0])).map((m) => m[1]).join(", ")}, waterfront, waterfront_type, parking:raw->details->>parkingFeatures`)
      .eq("status", "A").gt("price", 0).gte("lat", lat0 - dLat).lte("lat", lat0 + dLat).gte("lng", lng0 - dLng).lte("lng", lng0 + dLng).order("id").range(from, from + 999);
    if (error) throw error;
    all.push(...(data || [])); if ((data || []).length < 1000) break;
  }
  const east = await saanichFilter("saanich-east", db), west = await saanichFilter("saanich-west", db);
  const townOf = new Map<string, string>(); for (const c of served) if (!c.startsWith("saanich")) for (const k of keys(c)) if (!townOf.has(k) || slugify(k) === c) townOf.set(k, c);
  const by = new Map<string, any[]>();
  for (const l of countable(all)) {
    const nc = String(l.normalized_city || "").toLowerCase();
    if (mine.includes(nc) && !(nc === "saanich" && !inTown(l))) continue;
    const town = nc === "saanich" ? (east(l) ? "saanich-east" : west(l) ? "saanich-west" : "") : townOf.get(nc) || "";
    if (!town || town === city || ISLES.includes(town) || !served.has(town) || !l.mls_number) continue;
    if (Number(l.price) < 500000 && FRACTION.test(String(l.description || ""))) continue;
    const r = typeAndFlags(l); if (r) by.has(town) ? by.get(town)!.push([l, r]) : by.set(town, [[l, r]]);
  }
  const towns = [...by].map(([s, v]) => ({ s, n: title(s), km: Math.round(mid(v.map(([l]) => kmTo(l)))), v })).filter((t) => t.km <= NEAR_KM).sort((a, b) => a.km - b.km).slice(0, 8);
  return { towns: towns.map(({ s, n, km }) => ({ s, n, km })), homes: towns.flatMap((t, i) => t.v.map(([l, r]) => [i, Number(l.price), Number(l.beds) || 0, r.t, r.flags])) };
}

export async function finderData(kind: "parks" | "areas", city: string, site: any = null) {
  const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  return kind === "parks" ? parksFinder(db) : areasFinder(db, city, site);
}
