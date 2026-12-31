// gv-collections: menu counts, Comox/Greater Victoria collections code, the Saanich East/West split, and new collection pages for Sooke + Greater Victoria.
// Run from the bcrealestate-modal-v2 folder:
//   node scripts/gv-collections.mjs patch     edits the code files (safe to run again)
//   node scripts/gv-collections.mjs           dry run: shows each new page and how many listings match. Writes nothing.
//   node scripts/gv-collections.mjs --go      adds the pages to Supabase (they are live right away)
//   node scripts/gv-collections.mjs --undo    removes only the pages listed below that this script added (needs gv-collections-added.json)
import fs from "node:fs";

const MIN = 4; // skip a page with fewer matching listings than this
const DOMAIN = "bc.realestate";
const UNDO_FILE = "gv-collections-added.json";

/* ---------- code edits ---------- */
const EDITS = [
  { name: "Types menu: Greater Victoria + Saanich", file: "src/components/SiteNav.astro", mark: "nav-gv-counts-v1",
    from: 'const { data } = await memo("nav-type-counts-v4:" + cityName',
    to: `const gvSlug = slugify(city); // nav-gv-counts-v1: no listing row has the city "greater victoria" or "saanich east/west", so use the district-matched set
    const gvRows = ["greater-victoria", "saanich-east", "saanich-west"].includes(gvSlug) ? (await (await import("../lib/greaterVictoria")).loadGreaterVictoriaData()).listings.filter((r: any) => gvSlug === "greater-victoria" || r.__gvDistrict === gvSlug).map((r: any) => gvSlug === "greater-victoria" ? { ...r, normalized_area: r.__gvDistrict } : r) : null;
    const { data } = gvRows ? { data: gvRows } : await memo("nav-type-counts-v4:" + cityName` },
  { name: "Types menu: Comox + Nanaimo", file: "src/components/SiteNav.astro", mark: "nav-town-keys-v1",
    from: 'address, description").ilike("normalized_city", cityName)',
    to: 'address, description").in("normalized_city", /* nav-town-keys-v1: same towns as the pages */ cityName === "comox" ? ["comox", "courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"] : cityName === "nanaimo" ? ["nanaimo", "lantzville"] : [cityName, slugify(city)])' },
  { name: "Collections: Comox towns", file: "src/lib/collections.ts", mark: "comox-towns-v1",
    from: '...(c === "nanaimo" ? ["lantzville"] : [])',
    to: '...(c === "nanaimo" ? ["lantzville"] : c === "comox" ? ["courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"] /* comox-towns-v1 */ : [])' },
  { name: "Collections: Greater Victoria homepage cards", file: "src/lib/collections.ts", mark: "gv-inventory-v1",
    from: "  const keys = Array.from(new Set([c, c.replace(/-/g, \" \")",
    to: `  if (c === "greater-victoria") { // gv-inventory-v1: listings are filed under the districts, never under "greater victoria"
    try {
      const { loadGreaterVictoriaData } = await import("./greaterVictoria");
      const rows = (await loadGreaterVictoriaData())?.listings || [];
      memo.set(mk, { exp: Date.now() + 10 * 60_000, rows });
      return rows;
    } catch { return []; }
  }
  const keys = Array.from(new Set([c, c.replace(/-/g, " ")` },
  { name: "Collections page: accept a market name", file: "src/pages/[city]/collections.astro", mark: "gv-collections-v1",
    from: 'const city = String(Astro.params.city || "nanaimo").toLowerCase().trim();',
    to: 'const city = String(Astro.props.marketCity || Astro.params.city || "nanaimo").toLowerCase().trim(); // gv-collections-v1' },
  { name: "Greater Victoria pages: correct canonical", file: "src/pages/[city]/[slug].astro", mark: "gv-canonical-v1",
    from: "canonical={__portalCanonical || undefined}",
    to: "canonical={__portalCanonical || (isGvIntentRewrite ? new URL(`/greater-victoria/${slug}`, Astro.url.origin).href : undefined) /* gv-canonical-v1 */}" },
  /* Saanich: one feed ("saanich") covers East and West, so split it by the drawn neighbourhoods, like the homepage list does */
  { name: "Saanich split: collections page import", file: "src/pages/[city]/collections.astro", mark: "lib/saanichSplit",
    from: 'import { loadGreaterVictoriaData } from "../../lib/greaterVictoria";',
    to: 'import { loadGreaterVictoriaData } from "../../lib/greaterVictoria";\nimport { saanichFilter } from "../../lib/saanichSplit"; // saanich-split-v1' },
  { name: "Saanich split: collections page counts", file: "src/pages/[city]/collections.astro", mark: "filter(await saanichFilter(",
    from: "inventory = r.data || [];", to: "inventory = (r.data || []).filter(await saanichFilter(city, supabase));" },
  { name: "Saanich split: collection cards, towns", file: "src/lib/collections.ts", mark: 'c.startsWith("saanich-")',
    from: 'const keys = Array.from(new Set([c, c.replace(/-/g, " ")', to: 'const keys = Array.from(new Set([c, c.replace(/-/g, " "), ...(c.startsWith("saanich-") ? ["saanich"] : [])' },
  { name: "Saanich split: collection cards, counts", file: "src/lib/collections.ts", mark: "saanich-split-v1",
    from: "const rows = r.data || [];", to: 'const rows = (r.data || []).filter(await (await import("./saanichSplit")).saanichFilter(c, sb)); // saanich-split-v1' },
  { name: "Saanich split: type/search pages import", file: "src/pages/[city]/[slug].astro", mark: "lib/saanichSplit",
    from: 'import { polygonRings, insidePolygon } from "../../lib/intentCounts";',
    to: 'import { polygonRings, insidePolygon } from "../../lib/intentCounts";\nimport { saanichFilter } from "../../lib/saanichSplit"; // saanich-split-v1' },
  { name: "Saanich split: type/search pages menus", file: "src/pages/[city]/[slug].astro", mark: "const inSaanichHalf",
    from: "const navRows = (navRowsAll || []).filter((row: any) =>",
    to: "const inSaanichHalf = await saanichFilter(city, supabase);\nconst navRows = (navRowsAll || []).filter(inSaanichHalf).filter((row: any) =>" },
  { name: "Saanich split: type/search pages prices", file: "src/pages/[city]/[slug].astro", mark: "((await query).data || []).filter(inSaanichHalf)",
    from: ": (await query).data || [];", to: ": ((await query).data || []).filter(inSaanichHalf);" },
  { name: "Saanich split: type/search pages listings", file: "src/pages/[city]/[slug].astro", mark: "rawListings = (rawListings || []).filter(inSaanichHalf)",
    from: "let listings = rawListings || [];", to: "rawListings = (rawListings || []).filter(inSaanichHalf);\nlet listings = rawListings || [];" },
  { name: "Saanich split: type/search pages filters", file: "src/pages/[city]/[slug].astro", mark: "(factRows || []).filter(inSaanichHalf)",
    from: "return (factRows || []).filter(", to: "return (factRows || []).filter(inSaanichHalf).filter(" },
  { name: "Saanich split: live search import", file: "src/pages/api/home-listings.ts", mark: "lib/saanichSplit",
    from: "export const GET: APIRoute = async ({ request }) => {",
    to: 'import { saanichFilter } from "../../lib/saanichSplit"; // saanich-split-v1\nexport const GET: APIRoute = async ({ request }) => {' },
  { name: "Saanich split: live search", file: "src/pages/api/home-listings.ts", mark: "allCityRows",
    from: "const { data, error } = await query;",
    to: "const { data: allCityRows, error }: any = await query;\n  const data: any[] | null = id || ids.length ? allCityRows : (allCityRows || []).filter(await saanichFilter(city, supabase)); // looking up named homes is never narrowed" },
  { name: "Saanich split: homepage helper", file: "src/pages/[city]/index.astro", mark: "const saanichHalf",
    from: "const isSaanichEastListing = (listing: any) =>",
    to: "// saanich-split-v1: the same split for the page's counts\nconst saanichHalf = (res: any) => (isSaanichDistrictMarket && res?.data ? { ...res, data: res.data.filter((r: any) => isSaanichEastListing(r)) } : res);\nconst isSaanichEastListing = (listing: any) =>" },
  { name: "Saanich split: homepage waterfront data", file: "src/pages/[city]/index.astro", mark: '.select("waterfront_type, lat, lng")',
    from: '.select("waterfront_type")', to: '.select("waterfront_type, lat, lng")' },
  { name: "Saanich split: homepage view data", file: "src/pages/[city]/index.astro", mark: '.select("view_type, lat, lng")',
    from: '.select("view_type")', to: '.select("view_type, lat, lng")' },
  { name: "Saanich split: homepage waterfront counts", file: "src/pages/[city]/index.astro", mark: "saanichHalf(await __pf_waterfront)",
    from: ": await __pf_waterfront;", to: ": saanichHalf(await __pf_waterfront);" },
  { name: "Saanich split: homepage view counts", file: "src/pages/[city]/index.astro", mark: "saanichHalf(await __pf_view)",
    from: ": await __pf_view;", to: ": saanichHalf(await __pf_view);" },
  { name: "Saanich split: homepage popular searches", file: "src/pages/[city]/index.astro", mark: "saanichHalf(await __pf_relatedInv)",
    from: ": await __pf_relatedInv;", to: ": saanichHalf(await __pf_relatedInv);" },
  { name: "Saanich split: homepage search counts", file: "src/pages/[city]/index.astro", mark: "saanichHalf(await __pf_heroFacts)",
    from: "const { data: hf } = await __pf_heroFacts;", to: "const { data: hf } = saanichHalf(await __pf_heroFacts);" },
  { name: "Saanich split: homepage daily home data", file: "src/pages/[city]/index.astro", mark: '.select("mls_number, address, price, normalized_type, image_url, lat, lng")',
    from: '.select("mls_number, address, price, normalized_type, image_url")', to: '.select("mls_number, address, price, normalized_type, image_url, lat, lng")' },
  { name: "Saanich split: homepage daily home", file: "src/pages/[city]/index.astro", mark: "saanichHalf({ data }).data",
    from: "pool = data || [];", to: "pool = saanichHalf({ data }).data || [];" },
];
const NEW_LIB = "src/lib/saanichSplit.ts";
const NEW_LIB_BODY = `// saanich-split-v1: the feed files every Saanich home under "saanich". The drawn neighbourhoods say whether it is East or West.
import { polygonRings, insidePolygon } from "./intentCounts";
import { memo } from "./memo";

/** A filter for listing rows (they need lat and lng). Lets everything through for any other city, or if no areas are drawn. */
export async function saanichFilter(city: unknown, db: any): Promise<(row: any) => boolean> {
  const slug = String(city || "").trim().toLowerCase().replace(/\\s+/g, "-");
  if (slug !== "saanich-east" && slug !== "saanich-west") return () => true;
  const { data, error }: any = await memo("saanich-split:" + slug, 10 * 60 * 1000, () =>
    db.from("area_boundaries").select("polygon_geojson").in("city", [slug, slug.replace("-", " ")]).not("polygon_geojson", "is", null));
  if (error) console.error("Saanich split:", error.message);
  const shapes = (data || []).map((b: any) => polygonRings(b.polygon_geojson)).filter((rings: any[]) => rings.length);
  return shapes.length ? (row: any) => shapes.some((rings: any[]) => insidePolygon(row, rings)) : () => true;
}
`;
const NEW_FILE = "src/pages/greater-victoria/collections.astro";
const NEW_BODY = `---
// gv-collections-v1: without this file the address fell through to [area].astro, which looked for a city called "greater-victoria-intent"
import CityCollections from "../[city]/collections.astro";
export const prerender = false;
---
<CityCollections marketCity="greater-victoria" />
`;

function patch() {
  // Check everything first, so a mismatch changes nothing at all.
  const texts = new Map(); const log = [];
  for (const e of EDITS) {
    if (!fs.existsSync(e.file)) { console.error("Stopped, nothing changed: can't find " + e.file + ". Run this from the bcrealestate-modal-v2 folder."); process.exit(1); }
    const s = texts.get(e.file) ?? fs.readFileSync(e.file, "utf8");
    if (s.includes(e.mark)) { texts.set(e.file, s); log.push("already done  " + e.name); continue; }
    const n = s.split(e.from).length - 1;
    if (n !== 1) { console.error(`Stopped, nothing changed: expected 1 match for "${e.name}", found ${n}.`); process.exit(1); }
    texts.set(e.file, s.split(e.from).join(e.to)); log.push("patched       " + e.name);
  }
  for (const [f, s] of texts) if (fs.readFileSync(f, "utf8") !== s) fs.writeFileSync(f, s, "utf8");
  for (const [f, body] of [[NEW_LIB, NEW_LIB_BODY], [NEW_FILE, NEW_BODY]]) {
    if (fs.existsSync(f)) log.push("already there " + f);
    else { fs.writeFileSync(f, body, "utf8"); log.push("created       " + f); }
  }
  console.log(log.join("\n"));
}

/* ---------- new pages ---------- */
const SOOKE = [
  { slug: "sooke-oceanfront-homes", hero_heading: "Sooke Oceanfront Homes", filter: { requires_waterfront: true, waterfront_type: "oceanfront" },
    intro_copy: "Homes on the ocean in Sooke, as marked on the MLS. A view alone doesn't count. Ask how you reach the water, what condition the bank is in, and whether any dock or stairs have approval.",
    seo_title: "Sooke Oceanfront Homes for Sale", meta_description: "Oceanfront homes for sale in Sooke, BC, from the MLS waterfront field. Compare prices and see what to ask about banks, docks and water access." },
  { slug: "sooke-ocean-view-homes", hero_heading: "Sooke Ocean View Homes", filter: { view_type: "ocean" },
    intro_copy: "Sooke homes with an ocean view noted on the MLS. Many are up the hill, not on the water. Trees grow and lots get built on, so ask what could go up in front of the view.",
    seo_title: "Sooke Ocean View Homes for Sale", meta_description: "Homes with an ocean view for sale in Sooke, BC. See current listings, prices and a map, and what to check before you count on the view." },
  { slug: "sooke-acreage-homes", hero_heading: "Sooke Homes on 1+ Acres", filter: { property_type: "house", min_lot_sqft: 43560 },
    intro_copy: "Houses on an acre or more around Sooke. Many rural properties use a well and a septic system, so ask for the water test, the well's flow rate and the septic records before you write an offer.",
    seo_title: "Sooke Acreages for Sale | Houses on 1+ Acres", meta_description: "Houses on one acre or more for sale in Sooke, BC. Compare lot sizes and prices, and see what to ask about wells, septic and zoning." },
  { slug: "sooke-homes-with-suite", hero_heading: "Sooke Homes With a Suite", filter: { requires_suite: true },
    intro_copy: "Sooke homes with a suite mentioned in the listing. Ask whether it was built with permits, how it's metered, and what the zoning allows before you count on the rent.",
    seo_title: "Sooke Homes With a Suite for Sale", meta_description: "Homes with a suite for sale in Sooke, BC. See prices and photos, and what to check about permits, zoning and rental income." },
  { slug: "sooke-new-construction-homes", hero_heading: "Sooke New Construction Homes", filter: { property_type: "house,townhouse,condo", min_year: 2025 },
    intro_copy: "Houses, townhomes and condos in Sooke built in 2025 or later. Check whether GST is on top of the price, who provides the home warranty, and what is still unfinished, such as landscaping or fencing.",
    seo_title: "Sooke New Construction Homes for Sale", meta_description: "New houses, townhomes and condos for sale in Sooke, BC, built in 2025 or later. What to ask about GST, warranty and unfinished work." },
  { slug: "sooke-homes-under-800k", hero_heading: "Sooke Homes Under $800K", filter: { property_type: "house", price_max: 800000 },
    intro_copy: "Every detached house listed in Sooke up to $800,000. Some of the lowest prices can be part shares or homes that need work, so read the ownership details and disclosure first.",
    seo_title: "Sooke Homes for Sale Under $800K", meta_description: "Detached houses for sale in Sooke, BC up to $800,000, updated as listings change. Compare size, age and lot." },
  { slug: "sooke-luxury-homes", hero_heading: "Sooke Luxury Homes Over $1.5M", filter: { property_type: "house", price_min: 1500000 },
    intro_copy: "Sooke houses priced at $1.5 million and up. At this price you are often paying for land and shoreline as much as the house, so compare lot size and water access along with the finishes.",
    seo_title: "Sooke Luxury Homes for Sale Over $1.5M", meta_description: "Luxury houses for sale in Sooke, BC from $1.5 million, with photos, prices, lot sizes and a map." },
];
const GV = [
  { slug: "greater-victoria-oceanfront-homes", hero_heading: "Greater Victoria Oceanfront Homes", filter: { requires_waterfront: true, waterfront_type: "oceanfront" },
    intro_copy: "Oceanfront homes across Greater Victoria, from Sooke to Sidney, as marked on the MLS. Condos on the water are included. Ask about the bank, the seawall and any strata repairs that are coming up.",
    seo_title: "Greater Victoria Oceanfront Homes for Sale", meta_description: "Oceanfront houses and condos for sale across Greater Victoria, from Sooke to Sidney. Compare districts, prices and what to check on the shoreline." },
  { slug: "greater-victoria-ocean-view-homes", hero_heading: "Greater Victoria Ocean View Homes", filter: { view_type: "ocean" },
    intro_copy: "Homes with an ocean view noted on the MLS, in every Greater Victoria district. Compare the same view in two districts before you decide, because prices can be far apart.",
    seo_title: "Greater Victoria Ocean View Homes for Sale", meta_description: "Homes with an ocean view for sale in every Greater Victoria district. Compare prices by area on one map." },
  { slug: "greater-victoria-homes-with-suite", hero_heading: "Greater Victoria Homes With a Suite", filter: { requires_suite: true },
    intro_copy: "Homes with a suite mentioned in the listing, across all of Greater Victoria. Each municipality sets its own suite rules, so check with the one the house is in and ask for the permits.",
    seo_title: "Greater Victoria Homes With a Suite for Sale", meta_description: "Homes with a suite for sale across Greater Victoria. Compare districts and prices, and see what to check about permits and local rules." },
  { slug: "greater-victoria-acreage-homes", hero_heading: "Greater Victoria Homes on 2+ Acres", filter: { property_type: "house", min_lot_sqft: 87120 },
    intro_copy: "Houses on two acres or more anywhere in Greater Victoria. Check whether the land is in the Agricultural Land Reserve, and ask about the well, the septic and what else you may build.",
    seo_title: "Greater Victoria Acreages for Sale | Houses on 2+ Acres", meta_description: "Houses on two acres or more for sale across Greater Victoria. Compare districts, and see what to ask about the ALR, wells and septic." },
  { slug: "greater-victoria-new-construction-homes", hero_heading: "Greater Victoria New Construction Homes", filter: { property_type: "house,townhouse,condo", min_year: 2025 },
    intro_copy: "Houses, townhomes and condos built in 2025 or later across Greater Victoria. Ask whether GST is included, when the home will be finished, and who provides the warranty.",
    seo_title: "Greater Victoria New Construction Homes for Sale", meta_description: "New houses, townhomes and condos for sale across Greater Victoria, built in 2025 or later. Compare districts, prices and completion." },
  { slug: "greater-victoria-homes-under-900k", hero_heading: "Greater Victoria Homes Under $900K", filter: { property_type: "house", price_max: 900000 },
    intro_copy: "Every detached house listed up to $900,000 in Greater Victoria. Looking at all the districts together shows how much further your budget goes in some than in others.",
    seo_title: "Greater Victoria Houses for Sale Under $900K", meta_description: "Detached houses for sale up to $900,000 across Greater Victoria. Compare what the same budget buys in each district." },
  { slug: "greater-victoria-condos-under-500k", hero_heading: "Greater Victoria Condos Under $500K", filter: { property_type: "condo", price_max: 500000 },
    intro_copy: "Condos listed up to $500,000 across Greater Victoria. Add the monthly strata fee to the mortgage payment when you compare, and read the depreciation report and the last two years of minutes.",
    seo_title: "Greater Victoria Condos for Sale Under $500K", meta_description: "Condos for sale up to $500,000 across Greater Victoria. Compare districts and strata fees, and see which documents to read first." },
  { slug: "greater-victoria-townhomes-under-750k", hero_heading: "Greater Victoria Townhomes Under $750K", filter: { property_type: "townhouse", price_max: 750000 },
    intro_copy: "Townhomes listed up to $750,000 across Greater Victoria. Ask what the strata looks after and what falls to you, such as the roof, windows, decks and yard.",
    seo_title: "Greater Victoria Townhomes for Sale Under $750K", meta_description: "Townhomes for sale up to $750,000 across Greater Victoria. Compare districts, size and strata fees." },
  { slug: "greater-victoria-luxury-homes", hero_heading: "Greater Victoria Luxury Homes Over $3M", filter: { property_type: "house", price_min: 3000000 },
    intro_copy: "Houses priced at $3 million and up across Greater Victoria. Homes at this price can be hard to compare, so look at land, shoreline and age as well as the square footage.",
    seo_title: "Greater Victoria Luxury Homes for Sale Over $3M", meta_description: "Luxury houses for sale from $3 million across Greater Victoria. Compare districts, waterfront, land and age." },
];
const DISTRICTS = ["victoria", "victoria-west", "saanich-east", "saanich-west", "oak-bay", "esquimalt", "view-royal", "colwood", "langford", "highlands", "metchosin", "sooke", "central-saanich", "north-saanich", "sidney"];
const GV_KEYS = [...new Set([...DISTRICTS.flatMap((d) => [d, d.replace(/-/g, " ")]), "saanich"])];

const num = (v) => Number(v || 0) || 0;
function matches(f, rows) {
  const types = String(f.property_type || "").split(",").filter(Boolean);
  const lot = (l) => num(l.lot_size_sqft) || num(l.lot_size_acres) * 43560;
  return rows.filter((l) =>
    (!types.length || types.includes(String(l.normalized_type || "").toLowerCase())) &&
    (!f.view_type || /\bocean\b/.test(String(l.view_type || "").toLowerCase())) &&
    (!f.waterfront_type || String(l.waterfront_type || "").trim().toLowerCase() === f.waterfront_type) &&
    (!f.requires_suite || l.has_suite === true) &&
    (!f.price_min || num(l.price) >= f.price_min) && (!f.price_max || num(l.price) <= f.price_max) &&
    (!f.min_lot_sqft || lot(l) >= f.min_lot_sqft) && (!f.min_year || num(l.year_built) >= f.min_year));
}

async function connect() {
  await import("dotenv/config");
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error("Stopped: PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing from .env."); process.exit(1); }
  return createClient(url, key, { auth: { persistSession: false } });
}
const fail = (m) => { console.error("Stopped: " + m); process.exit(1); };

async function pages(go) {
  const db = await connect();
  const added = fs.existsSync(UNDO_FILE) ? JSON.parse(fs.readFileSync(UNDO_FILE, "utf8")) : [];
  for (const [city, list, keys] of [["sooke", SOOKE, ["sooke"]], ["greater-victoria", GV, GV_KEYS]]) {
    console.log("\n" + city);
    const { data: sites, error: e1 } = await db.from("sites").select("id, city").eq("domain", DOMAIN).in("city", [...new Set([city, city.replace(/-/g, " ")])]);
    if (e1) fail(e1.message);
    if (sites.length !== 1) { console.log(`  skipped: found ${sites.length} ${DOMAIN} site records for this city, expected 1. Tell Claude.`); continue; }
    const { data: have, error: e2 } = await db.from("intent_pages").select("slug").eq("site_id", sites[0].id).eq("city", city);
    if (e2) fail(e2.message);
    const taken = new Set(have.map((p) => p.slug));
    const byMls = new Map();
    for (let from = 0; ; ) {
      const { data, error } = await db.from("listing_rows").select("id, mls_number, normalized_type, price, view_type, waterfront_type, has_suite, lot_size_sqft, lot_size_acres, year_built")
        .in("normalized_city", keys).eq("status", "A").neq("property_type", "Lease").order("id").range(from, from + 499);
      if (error) fail(error.message);
      for (const r of data) if (!(num(r.price) > 0 && num(r.price) < 50000)) byMls.set(String(r.mls_number || r.id), r);
      if (data.length < 500) break;
      from += 500;
    }
    const rows = [...byMls.values()];
    console.log(`  ${rows.length} active listings`);
    let order = have.length;
    for (const { filter, ...p } of list) {
      const n = matches(filter, rows).length, label = `${p.hero_heading} (${n})`;
      if (taken.has(p.slug)) { console.log("  already there  " + label); continue; }
      if (n < MIN) { console.log("  skipped, few   " + label); continue; }
      if (!go) { console.log("  would add      " + label); continue; }
      const { data, error } = await db.from("intent_pages").insert({ site_id: sites[0].id, city, is_published: true, lifestyle_angle: "category", sort_order: ++order, ...p, ...filter }).select("id").single();
      if (error) fail(`${p.slug}: ${error.message}`);
      added.push({ id: data.id, slug: p.slug }); fs.writeFileSync(UNDO_FILE, JSON.stringify(added, null, 1));
      console.log("  added          " + label);
    }
  }
  console.log(go ? "\nDone." : "\nDry run only, nothing written. Add --go to create them.");
}

async function undo() {
  if (!fs.existsSync(UNDO_FILE)) fail("no " + UNDO_FILE + ", so there is nothing to undo.");
  const db = await connect();
  for (const { id, slug } of JSON.parse(fs.readFileSync(UNDO_FILE, "utf8"))) {
    const { error } = await db.from("intent_pages").delete().eq("id", id).eq("slug", slug);
    if (error) fail(`${slug}: ${error.message}`);
    console.log("removed  " + slug);
  }
  fs.renameSync(UNDO_FILE, UNDO_FILE + ".undone");
}

const args = process.argv.slice(2);
const bad = args.find((a) => !["patch", "--go", "--undo"].includes(a));
if (bad || args.length > 1) fail("use one of: patch, --go, --undo, or nothing for a dry run.");
if (args[0] === "patch") patch(); else if (args[0] === "--undo") await undo(); else await pages(args[0] === "--go");
