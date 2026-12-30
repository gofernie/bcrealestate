// home-finder-v1: "Find my home" for any site. The questions come from the site's own homes and its Specialist setting, never from its
// domain name. A mobile-homes site is asked about parks (55+, pets); every other site about type, bedrooms and must-haves, by neighbourhood.
import { createClient } from "@supabase/supabase-js";
import { mobileHomeParks } from "../data/mobileHomeParks";
import { refreshParks, parkForListing } from "./parks";
import { addressText, looksLikeLand, notReallyMobile } from "./listingKind";
import { countable, FRACTION, inBoundary } from "./areaCardFacts";
import { currentFocus, focusAllowsType, focusWords } from "./siteFocus";

const slugify = (v: any) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const title = (v: any) => String(v || "").replace(/^pq[\s-]+/i, "").replace(/[-_]+/g, " ").replace(/\s+(neighbou?rhood|area)$/i, "").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
const photoUrl = (v: any) => { const u = String(v || "").trim(); return !u || /placehold/.test(u) ? "" : /^https?:/.test(u) ? u : "https://cdn.repliers.io/" + u.replace(/^\//, ""); };

/** "parks", "areas" or "" (no finder here yet). Rollout: neighbourhood finders are live on bc.realestate's Nanaimo first; widen the last line to add more. */
export function finderKind(site: any, city: string): "parks" | "areas" | "" {
  const f = currentFocus();
  if (f?.types.length === 1 && f.types[0] === "mobile" && city === "nanaimo") return "parks"; // the parks list covers Nanaimo only
  if (!city || city === "greater-victoria") return "";
  return import.meta.env.DEV || (city === "nanaimo" && String(site?.domain || "").replace(/^www\./, "") === "bc.realestate") ? "areas" : "";
}

type Group = { n: string; s: string; at: [number, number] | null; href?: string; sub?: string; ph?: string; age?: string; pet?: string; noDogs?: boolean; ar?: string };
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

const TYPES: [string, string][] = [["house", "House"], ["condo", "Condo"], ["townhouse", "Townhome"], ["mobile", "Mobile home"], ["land", "Lot or land"]];
// each must-have is a column the saved-search emails can check too (pageSearch.ts "features")
const MUSTS: [string, string, string][] = [["s", "has_suite", "Suite"], ["o", "ocean_view", "Ocean view"], ["l", "single_level", "One level"], ["w", "has_shop", "Shop"]];

async function areasFinder(db: any, city: string) {
  const f = currentFocus(), cityTitle = title(city), place = focusWords(cityTitle).place;
  const keys = [...new Set(["saanich-east", "saanich-west"].includes(city) ? [city, city.replace(/-/g, " "), "saanich"]
    : city === "comox" ? ["comox", "courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"]
    : city === "nanaimo" ? ["nanaimo", "lantzville"] : [city, city.replace(/-/g, " ")])]; // same towns as the listings
  const [rows, bounds] = await Promise.all([
    db.from("listing_rows").select(`${BASE}, normalized_area, property_type, description, ${MUSTS.map((m) => m[1]).join(", ")}`).eq("status", "A").in("normalized_city", keys).limit(2000),
    db.from("area_boundaries").select("area_slug, area_name, polygon_geojson").in("city", [city, city.replace(/-/g, " ")]),
  ]);
  if (rows.error) throw rows.error;
  const areas = (bounds.data || []).map((b: any) => ({ s: slugify(b.area_slug || b.area_name), n: title(b.area_name || b.area_slug), geo: b.polygon_geojson })).filter((a: any) => a.s && a.n);
  const groups: Group[] = [], at = new Map<string, number>(), pts: [number, number][][] = [];
  const groupOf = (s: string, n: string, href?: string) => { if (!at.has(s)) { at.set(s, groups.length); groups.push({ n, s, href, at: null, ar: s }); pts.push([]); } return at.get(s)!; };
  const homes: any[] = [];
  for (const l of countable(rows.data || [])) {
    if (!l.mls_number || !(Number(l.price) > 0)) continue;
    if (Number(l.price) < 500000 && FRACTION.test(String(l.description || ""))) continue; // a share of a home isn't a home at that price
    // the same type and area rules as the site's search, so an email alert finds the same homes
    const nt = String(l.normalized_type || "").toLowerCase(), land = looksLikeLand(nt, l.property_type, l.address, l.description);
    const t = nt === "house" ? (land ? "land" : "house") : nt === "townhome" ? "townhouse" : land && nt !== "condo" && nt !== "townhouse" && nt !== "mobile" ? "land" : nt;
    if (t === "mobile" && notReallyMobile(l.mls_number, l.address)) continue;
    const lat = Number(l.lat), lng = Number(l.lng), name = slugify(l.normalized_area);
    const a = areas.find((x: any) => inBoundary(x.geo, lat, lng)) || areas.find((x: any) => x.s === name);
    const g = a ? groupOf(a.s, a.n, `/${city}/${a.s}`) : groupOf("other", `Elsewhere around ${place}`);
    if (lat && lng) pts[g].push([lat, lng]);
    homes.push(homeRow(l, g, t, MUSTS.filter((m) => l[m[1]] === true).map((m) => m[0]).join("")));
  }
  const mid = (v: number[]) => v.sort((x, y) => x - y)[Math.floor(v.length / 2)];
  groups.forEach((g, i) => { if (pts[i].length) g.at = [mid(pts[i].map((p) => p[0])), mid(pts[i].map((p) => p[1]))]; });
  const types = TYPES.filter(([k]) => focusAllowsType(k) && homes.some((h) => h[8] === k));
  // a must-have is only worth asking when some homes have it and some don't
  const musts = MUSTS.filter(([k]) => { if (k === "o" && (f?.waterfront || f?.view)) return false; const n = homes.filter((h) => h[9].includes(k)).length; return n >= 3 && n < homes.length * 0.9; });
  const named = groups.filter((g) => g.s !== "other").sort((a, b) => a.n.localeCompare(b.n));
  return {
    kind: "areas", one: "neighbourhood", many: "neighbourhoods", place, noun: focusWords(cityTitle).noun, rowLinks: false, groups, homes,
    note: "", empty: "Nothing for sale fits all of that today. Try taking off one answer, or get an email when one comes up.",
    questions: [
      ...(types.length > 1 ? [{ k: "type", ui: "pills", label: "What kind of home?", opts: [["", "Any"], ...types] }] : []),
      { k: "beds", ui: "pills", label: "How many bedrooms?", opts: [["", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"], ["4", "4+"]] },
      { k: "budget", ui: "select", label: "Budget", opts: [["", "Any price"]] },
      ...(named.length > 1 ? [{ k: "where", ui: "select", multi: true, label: "Part of town", opts: [["", `Anywhere in ${place}`], ...named.map((g) => [g.s, g.n])] }] : []),
      ...(musts.length ? [{ k: "must", ui: "checks", label: "Anything you must have?", opts: musts.map((m) => [m[0], m[2]]) }] : []),
    ],
  };
}

export async function finderData(kind: "parks" | "areas", city: string) {
  const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  return kind === "parks" ? parksFinder(db) : areasFinder(db, city);
}
