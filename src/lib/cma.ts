// cma-v1: agent-only comparative market analysis from the cached sold data.
// Comps come from sold_listings (sold price/date/sqft/location), enriched from listing_rows
// (beds, year built, lot, waterfront) by MLS number. Older sales are moved to today with the
// city's market_months sold index. Nothing here is public: it is only called from /admin/api/cma.
import { createClient } from "@supabase/supabase-js";
import { CITY_FETCH_GROUPS } from "./listings/refreshListingMarket";

// cma-group-v1: neighbouring towns whose sales count as local comps (Lantzville with Nanaimo, the site's own groups elsewhere)
const CMA_GROUPS: Record<string, string[]> = { nanaimo: ["Lantzville", "Protection Island"] };
export function cityGroup(city: string) {
  const k = city.toLowerCase().replace(/-/g, " ");
  const extra = CMA_GROUPS[k] || CITY_FETCH_GROUPS[k] || CITY_FETCH_GROUPS[city] || [];
  return [...new Set([k, ...extra.map((c) => c.toLowerCase())])];
}
const groupOr = (city: string) => cityGroup(city).flatMap((c) => [`city.ilike."${c}"`, `market_city.ilike."${c}"`]).join(",");

const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const num = (v: any) => { const n = Number(String(v ?? "").replace(/[^0-9.-]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
const str = (v: any) => String(v ?? "").trim();
// cma-addr-clean-v1: some feed rows store the address as the raw feed object ({"streetNumber":…}); turn it into "Unit 2 484 First Ave"
export function cleanAddr(v: any): string {
  let o: any = v;
  if (typeof v === "string") { const t = v.trim(); if (!t.startsWith("{")) return t; try { o = JSON.parse(t); } catch { return t; } }
  if (!o || typeof o !== "object") return str(v);
  const street = [o.streetNumber, o.streetName, o.streetSuffix, o.streetDirection].map((x: any) => str(x)).filter(Boolean).join(" ");
  const unit = str(o.unitNumber);
  return (unit ? unit + " " : "") + (street || str(o.addressKey) || str(o.city));
}
const lc = (v: any) => str(v).toLowerCase();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const median = (a: number[]) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const truthy = (v: any) => v === true || /^(true|yes|y|1)$/i.test(str(v));

export type Family = "house" | "condo" | "townhouse" | "mobile" | "land" | "multi" | "other"; // cma-multi-v1: duplex / triplex / multi-family
export function familyOf(t: any): Family {
  const s = lc(t);
  if (/mobile|manufact/.test(s)) return "mobile";
  if (/land|lot|acreage/.test(s)) return "land";
  if (/town|row/.test(s)) return "townhouse";
  if (/condo|apart/.test(s)) return "condo";
  if (/multi|duplex|triplex|fourplex|quadplex|fiveplex/.test(s) && !/half duplex/.test(s)) return "multi"; // cma-multi-v1
  if (/house|single|detached|cabin|recreation|half duplex/.test(s)) return "house";
  return "other";
}
const SUFFIX: Record<Family, string> = { house: "SFH", condo: "CON", townhouse: "TWN", mobile: "MOB", land: "LND", multi: "SFH", other: "" }; // multi-family is time-adjusted on the house index
const JUNK_TYPE = /fraction|timeshare|time share|commercial|business|parking|storage|locker|moorage|boat slip/i;
const JUNK_DESC = /\b(fractional|timeshare|time share|1\/\d+ (share|interest)|moorage|boat slip|parking stall|storage locker)\b/i;
const areaKey = (v: any) => lc(v).replace(/[-_]+/g, " ").replace(/\s+/g, " ");

function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// cma-img-v1: VIREB photos are stored as relative paths on the Repliers CDN
export const imgUrl = (v: any, size = "medium") => { const s = str(v); if (!s) return null; if (/^https?:\/\//i.test(s)) return s; return `https://cdn.repliers.io/${s.replace(/^\/+/, "")}?class=${size}`; };
/** cma-fe-v3: Xposure (AIR board) photos are numbered .L01, .L02 ...; return the ones that exist. */
export function xposureCandidates(photoKey: any, max = 30): string[] {
  const k = str(photoKey).toUpperCase(); if (!/^[0-9A-F]{8}$/.test(k)) return [];
  const base = `https://images.realtyserver.com/photo_server.php?btnSubmit=GetPhoto&board=air&name=${k}.L`;
  return Array.from({ length: max }, (_, i) => `${base}${String(i + 1).padStart(2, "0")}&hi_res=true`);
}
export async function xposurePhotos(photoKey: any, max = 30): Promise<string[]> {
  const cand = xposureCandidates(photoKey, max); if (!cand.length) return [];
  const ok = await Promise.all(cand.map((u) => fetch(u, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) })
    .then(async (r) => { // cma-fe-v3: a missing photo comes back as 200 image/jpeg with 0 bytes
      if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "")) { try { r.body?.cancel(); } catch {} return null; }
      const len = Number(r.headers.get("content-length") || "");
      if (Number.isFinite(len) && r.headers.get("content-length") != null) { try { r.body?.cancel(); } catch {} return len > 1000 ? u : null; }
      const b = await r.arrayBuffer(); return b.byteLength > 1000 ? u : null;
    }).catch(() => null)));
  return ok.filter(Boolean) as string[];
}
const lotOf = (r: any) => num(r?.lot_size_sqft) ?? (num(r?.lot_size_acres) ? Number(r.lot_size_acres) * 43560 : null);

// cma-history-v1: 17 years of VIREB sold data (Matrix "cma sold" exports, table cma_sales) for Nanaimo + Lantzville.
// Used for the subject's full sale history, filling in missing home details, and long-range "value since".
// cma-pq-v1: cma_sales now holds two VIREB areas, told apart by the Sub Area prefix ("Na ..." Nanaimo, "PQ ..." Parksville-Qualicum).
const NA = { prefix: "Na", label: "Nanaimo", first: "2009-01" }, PQ = { prefix: "PQ", label: "Parksville-Qualicum", first: "2010-01" }, FE = { prefix: "Fe", label: "Fernie", first: "1989-01" }; // cma-fe-v1
const CMA_REGIONS: Record<string, typeof NA> = {
  nanaimo: NA, lantzville: NA, cassidy: NA,
  parksville: PQ, "qualicum beach": PQ, "nanoose bay": PQ, "french creek": PQ, bowser: PQ, "deep bay": PQ, "qualicum bay": PQ,
  errington: PQ, coombs: PQ, hilliers: PQ, "whiskey creek": PQ, "little qualicum": PQ,
  fernie: FE, // cma-fe-v1
};
const cmaRegion = (city: string) => cityGroup(city).map((c) => CMA_REGIONS[c]).find(Boolean) || null;
const hasCmaSales = (city: string) => !!cmaRegion(city);
const SUBTYPE: Record<string, string> = { house: "Single Family Detached", condo: "Condo Apartment", townhouse: "Row/Townhouse", mobile: "Manufactured Home" };
function addrParts(a: any) {
  const s = cleanAddr(a).toUpperCase().replace(/[#,.]/g, " ").replace(/\s+/g, " ").trim();
  const m = s.match(/^(?:(?:UNIT|SUITE|APT|STE)\s+)?([A-Z0-9]+)\s*-\s*(\d+[A-Z]?)\s+(.+)$/)
    || s.match(/^(?:UNIT|SUITE|APT|STE)\s+([A-Z0-9]+)\s+(\d+[A-Z]?)\s+(.+)$/);
  if (m) return { unit: m[1], num: m[2], street: m[3] };
  const u2 = s.match(/^([A-Z0-9]+)\s+(\d+[A-Z]?)\s+([A-Z].*)$/); // "302 580 Stewart Ave"
  if (u2 && /\d/.test(u2[1])) return { unit: u2[1], num: u2[2], street: u2[3] };
  const n = s.match(/^(\d+[A-Z]?)\s+(.+)$/);
  return n ? { unit: "", num: n[1], street: n[2] } : null;
}
/** Every recorded sale of this address in cma_sales, newest first. */
async function cmaSalesFor(address: any, city: string): Promise<any[]> {
  const p = addrParts(address), reg = cmaRegion(city); if (!p || !reg) return [];
  const word = p.street.split(" ").find((w) => /^[A-Z]{2,}$/.test(w)) || p.street.split(" ")[0];
  const { data, error } = await db().from("cma_sales")
    .select("mls_no, address, unit_number, street_number, property_sub_type, sub_area, date_sold, price_sold, price_list, days_on_market, fin_sqft_total, beds, baths, year_built, lot_size_sqft, assessed_value, assessed_year, lat, lng, image_url") /* cma-fe-v2: lat, lng; cma-fe-v3: image_url */
    .ilike("address", `%${p.num} ${word}%`).ilike("sub_area", `${reg.prefix} %`).order("date_sold", { ascending: false }).limit(60);
  if (error) { console.error("cma_sales lookup failed:", error.message); return []; }
  const u = p.unit.replace(/^0+/, "");
  return (data || []).filter((r: any) => str(r.street_number).toUpperCase() === p.num && str(r.unit_number).toUpperCase().replace(/^0+/, "") === u);
}
/** Smoothed median $/sqft for a sub-type: the latest month, plus any months asked for (YYYY-MM). */
async function cmaIndex(subType: string, months: string[], city: string) {
  const reg = cmaRegion(city); if (!reg) return null;
  // cma-index-v2: sales-weighted trailing average so a thin month can't swing "today by index"
  const sb = db();
  const span = /detached/i.test(subType) ? 3 : 12;
  const want = [...new Set(months)].filter(Boolean).sort();
  const startM = want.length ? want[0] : iso(new Date(Date.now() - 400 * DAY)).slice(0, 7);
  const sd = new Date(startM + "-01T00:00:00Z"); sd.setUTCMonth(sd.getUTCMonth() - span - 1);
  const rows = await pageAll((a2, b2) => sb.from("cma_market_index_region").select("month, median_ppsf, sample_size").eq("region", reg.prefix.toLowerCase()).eq("property_sub_type", subType).gte("month", iso(sd).slice(0, 7) + "-01").order("month").range(a2, b2));
  const pts = rows.map((r: any) => ({ m: String(r.month).slice(0, 7), v: Number(r.median_ppsf), n: Number(r.sample_size) || 0 })).filter((p: any) => p.v > 0 && p.n >= 1);
  if (!pts.length) return null;
  const mi = (m: string) => { const [y, mo] = m.split("-").map(Number); return y * 12 + mo - 1; };
  const trail = (m: string) => { const c = mi(m); let sum = 0, w = 0; for (const p of pts) { const d = c - mi(p.m); if (d >= 0 && d < span) { sum += p.v * p.n; w += p.n; } } return w >= (span === 3 ? 10 : 15) ? sum / w : null; };
  const thisMonth = iso(new Date()).slice(0, 7);
  const done = pts.filter((p: any) => p.m < thisMonth);
  if (!done.length) return null;
  const asOf = done[done.length - 1].m, now = trail(asOf);
  if (!now) return null;
  const first = pts[0].m;
  return { now, asOf, at: (m: string) => (m < first ? null : trail(m)) };
}/** Attach the full sale history (with today's index value of each sale) and fill gaps from cma_sales. */
async function addHistory(city: string, s: Subject | null): Promise<Subject | null> {
  if (!s || !s.address || !hasCmaSales(city)) return s;
  try {
    const rows = await cmaSalesFor(s.address, city);
    if (!rows.length) return s;
    const subType = str(rows[0].property_sub_type) || SUBTYPE[s.family] || "";
    const idx = subType ? await cmaIndex(subType, rows.map((r) => String(r.date_sold).slice(0, 7)), city) : null;
    const history = rows.map((r: any) => {
      const then = idx?.at(String(r.date_sold).slice(0, 7)), f = idx && then ? idx.now / then : null;
      return { mls: str(r.mls_no), date: String(r.date_sold).slice(0, 10), price: Number(r.price_sold), listPrice: num(r.price_list), dom: r.days_on_market ?? null,
        sqft: num(r.fin_sqft_total), todayValue: f ? Math.round((Number(r.price_sold) * f) / 1000) * 1000 : null, change: f ? Math.round((f - 1) * 1000) / 10 : null };
    });
    const x = rows[0];
    return {
      ...s,
      sqft: s.sqft || num(x.fin_sqft_total), beds: s.beds || num(x.beds), baths: s.baths || num(x.baths),
      year: s.year || num(x.year_built), lot: s.lot || num(x.lot_size_sqft),
      history, historyIndex: idx ? { name: `${cmaRegion(city)?.label} ${subType} $/sq ft`, asOf: idx.asOf } : null,
      assessed: num(x.assessed_value) ? { value: Number(x.assessed_value), year: num(x.assessed_year) } : null,
    } as Subject;
  } catch (e: any) { console.error("CMA history failed:", e?.message || e); return s; }
}

async function pageAll(build: (a: number, b: number) => any) {
  const out: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

export type Subject = {
  mls?: string | null; address?: string | null; type?: string | null; family: Family; area?: string | null;
  sqft?: number | null; beds?: number | null; baths?: number | null; year?: number | null; lot?: number | null;
  lat?: number | null; lng?: number | null; waterfront?: boolean | null; listPrice?: number | null; status?: string | null; image?: string | null; lastSold?: { price: number; date: string } | null; project?: string[];
  history?: any[]; historyIndex?: { name: string; asOf: string } | null; assessed?: { value: number; year: number | null } | null; // cma-history-v1
  pending?: { mls: string | null; date: string | null; listPrice: number | null; dom: number | null } | null; // cma-pending-v1: never carries a price
};

const ROW_COLS = "mls_number, address, image_url, description, normalized_type, normalized_area, area, normalized_city, city, beds, baths, sqft, year_built, lot_size_sqft, lot_size_acres, waterfront, ocean_view, lat, lng, price, status, listed_at";

// cma-project-v1: listings sold for land / development / as a project don't value like finished homes
const PROJECT_STRONG = /\b(rezon\w*|subdivi\w*|build[- ]to[- ]suit|tear[- ]?down|handyman|fixer[- ]?upper|t\.?l\.?c\.?|as[- ]is|land value|value is in the land|contractor'?s? special|renovator'?s?|needs (work|renovation|updating)|bring your (tools|ideas|vision))\b/gi;
const PROJECT_WEAK = /\b(investors?|developers?|development (potential|opportunity|site)|holding property|redevelop\w*|potential to build)\b/gi;
// Backtest Nov 2026 (Nanaimo houses, 12 months): fixer wording -> CMA ~+20-30% high; development wording -> ~0% on average but scattered.
const FIXER = /teardown|tear down|tear-down|handyman|fixer|tlc|t\.l\.c|as-is|as is|needs (work|renovation|updating)|contractor|renovator|bring your/i;
export function projectKind(terms?: string[]) { const t = (terms || []).join(" "); return !t ? null : FIXER.test(t) ? "fixer" : "development"; }
export const FIXER_AUTO_CONDITION = -12; // Chris's call for fixers / renos
// Backtest: development wording + house built 1965 or earlier -> CMA ~+9% high (7 sales); newer houses ~0%.
export const OLD_DEV_AUTO_CONDITION = -8; // cma-olddev-v2: was -14 (start low); testing showed ~-8%, and 2025-26 VIREB sales of pre-1965 houses worded for development sold 6-10% under a lot-aware estimate
export function autoConditionFor(s: Subject) {
  const k = projectKind(s.project);
  if (k === "fixer") return FIXER_AUTO_CONDITION;
  if (k === "development" && s.year && s.year <= 1965) return OLD_DEV_AUTO_CONDITION;
  return 0;
}
export function projectTerms(desc: any) {
  const d = str(desc); if (!d) return [];
  const strong = [...new Set((d.match(PROJECT_STRONG) || []).map((x) => x.toLowerCase()))];
  const weak = [...new Set((d.match(PROJECT_WEAK) || []).map((x) => x.toLowerCase()))];
  return strong.length || weak.length >= 2 ? [...strong, ...weak].slice(0, 6) : [];
}

function subjectFromRow(r: any): Subject {
  return {
    project: projectTerms(r.description),
    mls: str(r.mls_number) || null, address: cleanAddr(r.address) || null, type: r.normalized_type, family: familyOf(r.normalized_type),
    area: str(r.normalized_area || r.area) || null, sqft: num(r.sqft), beds: num(r.beds), baths: num(r.baths), year: num(r.year_built),
    lot: lotOf(r), lat: num(r.lat) ? Number(r.lat) : null, lng: Number.isFinite(Number(r.lng)) && Number(r.lng) !== 0 ? Number(r.lng) : null,
    waterfront: r.waterfront == null ? null : truthy(r.waterfront), listPrice: num(r.price), status: str(r.status) || null, image: imgUrl(r.image_url, "medium"),
  };
}

// cma-enrich-v1: a listing record can lack position/year/lot that the home's sold record has; merge them.
async function enrichSubject(s: Subject | null): Promise<Subject | null> {
  if (!s) return s;
  const sb = db();
  const q = s.mls ? sb.from("sold_listings").select("*").eq("mls_number", s.mls) : s.address ? sb.from("sold_listings").select("*").ilike("address", s.address) : null;
  if (!q) return s;
  const rows: any[] = await q.order("sold_date", { ascending: false }).limit(3).then((r: any) => r.data || [], () => []);
  const x = rows[0]; if (!x) return s;
  const lng = Number.isFinite(Number(x.lng)) && Number(x.lng) !== 0 ? Number(x.lng) : null;
  return {
    ...s,
    lat: s.lat || num(x.lat), lng: s.lng || lng,
    year: s.year || num(x.year_built), lot: s.lot || num(x.lot_size_sqft),
    beds: s.beds || num(x.beds), baths: s.baths || num(x.baths), sqft: s.sqft || num(x.sqft),
    area: str(x.normalized_area) || s.area || str(x.raw_area) || null,
    lastSold: num(x.sold_price) ? { price: Number(x.sold_price), date: String(x.sold_date).slice(0, 10) } : null,
    image: s.image || imgUrl(x.image_url || (Array.isArray(x.images) ? x.images[0] : null), "medium"), // cma-photoread-sold-v1
    project: s.project && s.project.length ? s.project : projectTerms(x.description),
  };
}

// cma-pending-v1: an off-market listing that isn't in the sold data yet may be a pending sale.
// Ask the board feed for its status; show it as pending with the asking price only. The agreed price is never read or passed on.
const PENDING_STATUSES = new Set(["Sc", "Pnd", "Pc"]);
async function addPending(s: Subject | null): Promise<Subject | null> {
  if (!s || !s.mls || !s.status || s.status === "A" || s.status === "sold" || s.status === "S") return s;
  if ((s.history || []).some((h: any) => str(h.mls) === str(s.mls))) return s; // already closed and in the sold data
  const key = import.meta.env.REPLIERS_API_KEY; if (!key) return s;
  try {
    const r = await fetch(`https://api.repliers.io/listings?mlsNumber=${encodeURIComponent(String(s.mls))}&status=U`, { headers: { "REPLIERS-API-KEY": key } });
    if (!r.ok) return s;
    const j: any = await r.json();
    const x = (j.listings || []).find((l: any) => str(l.mlsNumber) === str(s.mls));
    if (!x || !PENDING_STATUSES.has(str(x.lastStatus))) return s;
    const t = x.timestamps || {};
    const date = String(t.unavailableDate || t.listingUpdated || x.updatedOn || "").slice(0, 10) || null;
    let dom = x.daysOnMarket != null && x.daysOnMarket !== "" ? Number(x.daysOnMarket) : null;
    if ((dom == null || !Number.isFinite(dom)) && x.listDate && date) dom = Math.round((Date.parse(date) - Date.parse(String(x.listDate).slice(0, 10))) / DAY);
    return { ...s, pending: { mls: str(x.mlsNumber) || null, date, listPrice: num(x.listPrice) || s.listPrice || null, dom: Number.isFinite(dom as number) ? dom : null } };
  } catch (e: any) { console.error("CMA pending check failed:", e?.message || e); return s; }
}

/** Find the subject home by MLS number or address. Returns matches to pick from when the address is ambiguous. */
export async function findSubject(city: string, q: { mls?: string; address?: string }) {
  const r: any = await findSubjectRaw(city, q);
  if (r.subject) r.subject = await addPending(await addHistory(city, await enrichSubject(r.subject))); // cma-history-v1, cma-pending-v1
  return r;
}
async function findSubjectRaw(city: string, q: { mls?: string; address?: string }) {
  const sb = db();
  const mls = str(q.mls).replace(/[^A-Za-z0-9]/g, "");
  if (mls) {
    const { data } = await sb.from("listing_rows").select(ROW_COLS).eq("mls_number", mls).limit(5);
    const r = (data || []).sort((a: any, b: any) => (b.sqft ? 1 : 0) - (a.sqft ? 1 : 0))[0];
    if (r) return { subject: subjectFromRow(r), matches: [] as any[] };
    const { data: s } = await sb.from("sold_listings").select("mls_number, normalized_type, normalized_area, raw_area, sqft, lat, lng, sold_price").eq("mls_number", mls).limit(1);
    if (s?.[0]) { const x = s[0]; return { subject: { mls, type: x.normalized_type, family: familyOf(x.normalized_type), area: x.normalized_area || x.raw_area, sqft: num(x.sqft), lat: num(x.lat), lng: Number.isFinite(Number(x.lng)) && Number(x.lng) !== 0 ? Number(x.lng) : null } as Subject, matches: [] }; }
    return { subject: null, matches: [], error: `MLS ${mls} isn't in the cache. Enter the details by hand instead.` };
  }
  const addr = str(q.address).replace(/[%,]/g, " ").replace(/\s+/g, " ").trim();
  if (addr.length < 4) return { subject: null, matches: [], error: "Enter an MLS number or more of the address." };
  // cma-addr-v2: match "7255 ellesmere drive" to "7255 Ellesmere Dr" in any city (Lantzville etc.), preferring this city
  const SUFFIX = /^(drive|dr|road|rd|street|st|avenue|ave|av|place|pl|crescent|cres|cr|way|court|ct|lane|ln|boulevard|blvd|terrace|terr|trail|trl|close|circle|cir|highway|hwy|view|rise|grove|gr)$/i;
  const words = addr.split(" ").filter((w, i, a) => !(i === a.length - 1 && a.length > 1 && SUFFIX.test(w)));
  const pattern = `%${words.join("%")}%`;
  const { data } = await sb.from("listing_rows").select(ROW_COLS).ilike("address", pattern).order("listed_at", { ascending: false }).limit(25);
  const inCity = (r: any) => [r.normalized_city, r.city].some((v) => areaKey(v) === areaKey(city));
  const seen = new Set<string>();
  let rows = (data || []).sort((a: any, b: any) => Number(inCity(b)) - Number(inCity(a)))
    .filter((r: any) => { const k = lc(r.address); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
  if (rows.length === 1) return { subject: subjectFromRow(rows[0]), matches: [] };
  if (rows.length > 1) return { subject: null, matches: rows.map((r: any) => ({ mls: r.mls_number, address: cleanAddr(r.address), area: r.normalized_area || r.area, city: r.city || r.normalized_city, type: r.normalized_type, status: r.status })) };
  // Sold before the active feed started? The sold cache keeps addresses now.
  const sold: any[] = await sb.from("sold_listings").select("mls_number, address, city, normalized_type, normalized_area, raw_area, sqft, beds, baths, year_built, lot_size_sqft, lat, lng, sold_price, sold_date")
    .ilike("address", pattern).order("sold_date", { ascending: false }).limit(5).then((r: any) => r.data || [], () => []);
  if (sold.length) {
    const x = sold[0];
    return { subject: { mls: x.mls_number, address: cleanAddr(x.address), type: x.normalized_type, family: familyOf(x.normalized_type), area: x.normalized_area || x.raw_area, sqft: num(x.sqft), beds: num(x.beds), baths: num(x.baths), year: num(x.year_built), lot: num(x.lot_size_sqft), lat: num(x.lat), lng: Number.isFinite(Number(x.lng)) && Number(x.lng) !== 0 ? Number(x.lng) : null, status: "sold" } as Subject, matches: [] };
  }
  // Not in the cache, but its street may be: borrow a neighbour's position so comps can still be matched by distance.
  const streetWords = words.filter((w) => !/^\d+[a-z]?$/i.test(w));
  let nearby: any = null;
  if (streetWords.length) {
    const { data: nb, error: nbErr } = await sb.from("listing_rows").select("address, lat, lng, normalized_area, area, city").ilike("address", `%${streetWords.join("%")}%`).limit(10);
    if (nbErr) console.error("CMA street lookup failed:", nbErr.message);
    let n0: any = (nb || []).find((r: any) => num(r.lat));
    if (!n0) {
      const sn: any[] = await sb.from("sold_listings").select("address, lat, lng, normalized_area, raw_area, city").ilike("address", `%${streetWords.join("%")}%`).limit(10).then((r: any) => r.data || [], () => []);
      const s0 = sn.find((r: any) => num(r.lat));
      if (s0) n0 = { ...s0, area: s0.raw_area };
    }
    if (n0 && num(n0.lat)) nearby = { address: n0.address, lat: Number(n0.lat), lng: Number(n0.lng), area: n0.normalized_area || n0.area, city: n0.city };
  }
  // cma-history-v1: sold before the feed cache started? cma_sales goes back to 2009 (Nanaimo).
  if (hasCmaSales(city)) {
    const hit = (await cmaSalesFor(addr, city))[0];
    if (hit) return { subject: { address: cleanAddr(hit.address), mls: hit.image_url ? str(hit.mls_no) : undefined, image: imgUrl(hit.image_url, "medium"), /* cma-fe-v3: Xposure photo + viewer */ type: hit.property_sub_type, family: familyOf(hit.property_sub_type),
      area: nearby?.area || str(hit.sub_area).replace(/^\S+\s/, "") || null, lat: nearby?.lat || num(hit.lat) || null, lng: nearby?.lng || num(hit.lng) || null, // cma-fe-v2
      sqft: num(hit.fin_sqft_total), beds: num(hit.beds), baths: num(hit.baths), year: num(hit.year_built), lot: num(hit.lot_size_sqft), status: "sold" } as Subject, matches: [] };
  }
  return { subject: null, matches: [], nearby, error: nearby
    ? `${addr} hasn't been listed or sold since the cache started. Enter its type and size below and value it again; it will be placed on the map next to ${nearby.address}.`
    : "No home at that address has been listed or sold since the cache started. Enter the details by hand instead." };
}

/** Monthly sold index for the city + property type, falling back to the city composite. */
async function loadIndex(city: string, family: Family) {
  const sb = db();
  const keys = [...new Set([city, city.replace(/-/g, " ")])];
  const { data: comps } = await sb.from("market_indexes").select("ticker, city").is("prop_type", null).is("area_slug", null).is("parent_ticker", null).in("city", keys);
  const comp = comps?.[0]?.ticker;
  if (!comp) return null;
  const { data: kids } = await sb.from("market_indexes").select("ticker").eq("parent_ticker", comp);
  const want = SUFFIX[family];
  const typeTicker = want ? (kids || []).map((k: any) => k.ticker).find((t: string) => (t.split(".")[1] || "").replace(/\d+$/, "") === want) : null;
  for (const ticker of [typeTicker, comp].filter(Boolean) as string[]) {
    const rows = await pageAll((a, b) => sb.from("market_months").select("month, sold_index").eq("ticker", ticker).not("sold_index", "is", null).order("month").range(a, b));
    const thisMonth = iso(new Date()).slice(0, 7);
    const pts = rows.map((r: any) => ({ m: String(r.month).slice(0, 7), v: Number(r.sold_index) })).filter((p) => p.v > 0 && p.m < thisMonth);
    if (pts.length < 6) continue;
    // 3-month centred average so one odd month doesn't swing an adjustment
    const sm = new Map<string, number>();
    const W = family === "condo" || family === "townhouse" ? 3 : 1; // cma-index-v2
    pts.forEach((p, i) => { const w = pts.slice(Math.max(0, i - W), i + W + 1); sm.set(p.m, w.reduce((s, x) => s + x.v, 0) / w.length); });
    const last = pts.slice(-3).reduce((s, x) => s + x.v, 0) / Math.min(3, pts.length);
    const first = pts[0].m;
    return {
      ticker, now: sm.get(pts[pts.length - 1].m) || last, asOf: pts[pts.length - 1].m, first,
      at(month: string) { if (sm.has(month)) return sm.get(month)!; if (month < first) return sm.get(first)!; let best = last; for (const [m, v] of sm) if (m <= month) best = v; return best; },
    };
  }
  return null;
}

/** Least squares with intercept; returns null if the system is singular. */
function ols(X: number[][], y: number[]) {
  const k = X[0].length + 1, A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (let i = 0; i < X.length; i++) { const r = [1, ...X[i]]; for (let a = 0; a < k; a++) { for (let b = 0; b < k; b++) A[a][b] += r[a] * r[b]; A[a][k] += r[a] * y[i]; } }
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-9) return null; [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((row, i) => row[k] / A[i][i]);
}

const STEPS = [
  { days: 180, km: 2, sq: 0.2, beds: 1, lot: 3, label: "Last 180 days, same area or within 2 km, ±20% size" },
  { days: 270, km: 3.5, sq: 0.25, beds: 1, lot: 3, label: "Widened: last 9 months, within 3.5 km, ±25% size" },
  { days: 365, km: 6, sq: 0.3, beds: 2, lot: 0, label: "Widened: last 12 months, within 6 km, ±30% size" },
  { days: 730, km: 0, sq: 0.35, beds: 2, lot: 0, label: "Widened: last 2 years, anywhere in the city, ±35% size" },
];

// cma-backtest-v1: steps 1-4 are the same for every home of a type, so cache them briefly.
const CTX = new Map<string, { at: number; v: Promise<any> }>();
function getContext(city: string, fam: Family, cutoff = "") {
  const k = `${city}|${fam}|${cutoff}`, hit = CTX.get(k);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.v;
  const v = buildContext(city, fam, cutoff); CTX.set(k, { at: Date.now(), v }); v.catch(() => CTX.delete(k));
  return v;
}

async function buildContext(city: string, fam: Family, cutoff = "") {
  const sb = db();
  const today = new Date();
  const since = iso(new Date(today.getTime() - 730 * DAY));
  const cityOr = groupOr(city);

  // 1. Pool: two years of this city's sales of the same kind of property
  const BASE = "mls_number, normalized_type, normalized_area, raw_area, sqft, lat, lng, list_price, sold_price, sold_date, dom, description";
  const soldQuery = (cols: string) => pageAll((a, b) => sb.from("sold_listings").select(cols)
    .or(cityOr).gte("sold_date", since).order("sold_date", { ascending: false }).range(a, b));
  // beds/year/lot columns arrive with the 20261125 migration; fall back if they aren't there yet
  const raw = await soldQuery(BASE + ", beds, baths, year_built, lot_size_sqft, address, image_url").catch(() => soldQuery(BASE + ", beds, baths, year_built, lot_size_sqft, address")).catch(() => soldQuery(BASE + ", beds, baths, year_built, lot_size_sqft")).catch(() => soldQuery(BASE));
  const famMatch = (t: any) => { const f = familyOf(t); return f === fam || (fam === "condo" && f === "townhouse") || (fam === "townhouse" && f === "condo"); };
  let pool = raw.filter((r) => num(r.sold_price) && r.sold_date && famMatch(r.normalized_type) && !JUNK_TYPE.test(str(r.normalized_type)) && !JUNK_DESC.test(str(r.description).slice(0, 160)));
  // cma-fe-v2: the feed has no solds for this city (Fernie is on another board)? use the Xposure/Matrix history in cma_sales
  const reg0 = cmaRegion(city);
  if (reg0 && raw.length < 20) {
    const cs: any[] = await pageAll((a, b) => sb.from("cma_sales")
      .select("mls_no, address, property_sub_type, sub_area, fin_sqft_total, beds, baths, year_built, lot_size_sqft, price_list, price_sold, date_sold, days_on_market, lat, lng, image_url, public_remarks") /* cma-fe-v3 */
      .ilike("sub_area", `${reg0.prefix} %`).gte("date_sold", since).order("date_sold", { ascending: false }).range(a, b)).catch((e: any) => { console.error("cma_sales pool failed:", e?.message || e); return []; });
    pool = pool.concat(cs.map((r: any) => ({
      mls_number: r.mls_no, normalized_type: r.property_sub_type, normalized_area: str(r.sub_area).slice(reg0.prefix.length + 1), raw_area: null,
      sqft: r.fin_sqft_total, lat: r.lat, lng: r.lng, list_price: r.price_list, sold_price: r.price_sold, sold_date: r.date_sold, dom: r.days_on_market,
      description: str(r.public_remarks), beds: r.beds, baths: r.baths, year_built: r.year_built, lot_size_sqft: r.lot_size_sqft, address: r.address, image_url: r.image_url || null, // cma-fe-v3
    })).filter((r: any) => num(r.sold_price) && r.sold_date && famMatch(r.normalized_type)));
  }

  // 2. Enrich with the listing record (beds, year, lot, waterfront, address)
  const extra = new Map<string, any>();
  const ids = [...new Set(pool.map((r) => str(r.mls_number)))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("listing_rows").select("mls_number, address, beds, baths, year_built, lot_size_sqft, lot_size_acres, waterfront, ocean_view, normalized_area, image_url").in("mls_number", ids.slice(i, i + 200));
    for (const r of data || []) { const k = str(r.mls_number), had = extra.get(k); if (!had || (!had.beds && r.beds)) extra.set(k, had && !r.image_url && had.image_url ? { ...r, image_url: had.image_url } : r); else if (had && !had.image_url && r.image_url) had.image_url = r.image_url; }
  }
  // cma-comp-photos-v1: no main photo on file? use the first photo from the listing's photo list
  const noPic = ids.filter((k) => extra.has(k) && !extra.get(k).image_url);
  for (let i = 0; i < noPic.length; i += 100) {
    const { data } = await sb.from("listing_rows").select("mls_number, images").in("mls_number", noPic.slice(i, i + 100));
    for (const r of data || []) {
      const x = extra.get(str(r.mls_number)); if (!x || x.image_url) continue;
      const first = (Array.isArray(r.images) ? r.images : []).map((im: any) => (typeof im === "string" ? im : im?.url || im?.src || im?.highRes || im?.mediumRes || "")).find(Boolean);
      if (first) x.image_url = first;
    }
  }

  // 3. Time adjustment from the sold index
  const index = await loadIndex(city, fam);
  const timeFactor = (date: string) => index ? clamp(index.now / index.at(date.slice(0, 7)), 0.8, 1.25) : 1;

  const comps0 = pool.map((r) => {
    const x = extra.get(str(r.mls_number)) || {};
    const price = Number(r.sold_price), tf = timeFactor(String(r.sold_date));
    return {
      mls: str(r.mls_number), address: cleanAddr(x.address) || cleanAddr(r.address) || null, type: r.normalized_type, family: familyOf(r.normalized_type),
      area: str(r.normalized_area || x.normalized_area || r.raw_area) || null,
      sqft: num(r.sqft), beds: num(r.beds) ?? num(x.beds), baths: num(r.baths) ?? num(x.baths), year: num(r.year_built) ?? num(x.year_built), lot: num(r.lot_size_sqft) ?? lotOf(x),
      lat: num(r.lat) ? Number(r.lat) : null, lng: Number.isFinite(Number(r.lng)) && Number(r.lng) !== 0 ? Number(r.lng) : null,
      waterfront: x.waterfront == null ? null : truthy(x.waterfront), image: imgUrl(x.image_url || r.image_url, "medium"),
      listPrice: num(r.list_price), soldPrice: price, soldDate: String(r.sold_date).slice(0, 10), dom: r.dom ?? null,
      days: Math.max(0, Math.round((today.getTime() - new Date(String(r.sold_date) + "T12:00:00Z").getTime()) / DAY)),
      timeFactor: tf, timePrice: price * tf, project: projectTerms(r.description),
    };
  });

  // 4. Rates for size, lot and age, worked out from the last year of this city's sales
  // cutoff (blind tests): fit only on the 12 months before the test window
  const cut0 = cutoff ? iso(new Date(new Date(cutoff + "T12:00:00Z").getTime() - 365 * DAY)) : "";
  // cma-owntype-rates-v1: fit size/age rates on this type only (townhouses were being priced with condo sales)
  const yr = comps0.filter((c) => (cutoff ? c.soldDate < cutoff && c.soldDate >= cut0 : c.days <= 365) && (fam === "land" || c.sqft) && c.family === fam);
  const ppsf = median(yr.filter((c) => c.sqft && c.sqft > 300).map((c) => c.timePrice / c.sqft!)) || 400;
  const useLot = fam === "house" || fam === "land" || fam === "multi";
  const rates: any = { source: "defaults", sqft: 0.5 * ppsf, lot: fam === "land" ? 4 : 2, year: fam === "house" || fam === "multi" ? 1500 : 1000, ppsf: Math.round(ppsf) };
  {
    const feats = (c: any) => fam === "land" ? (c.lot ? [c.lot] : null) : (c.sqft && c.year ? (useLot ? (c.lot ? [c.sqft, c.lot, c.year] : null) : [c.sqft, c.year]) : null);
    const rows = yr.map((c) => ({ f: feats(c), y: c.timePrice })).filter((r) => r.f && (useLot ? r.f[fam === "land" ? 0 : 1] < 5 * 43560 : true));
    if (rows.length >= 25) {
      const b = ols(rows.map((r) => r.f!), rows.map((r) => r.y));
      if (b) {
        if (fam === "land") rates.lot = clamp(b[1], 0.5, 40);
        else { rates.sqft = clamp(b[1], 0.4 * ppsf, 0.9 * ppsf); if (useLot) { rates.lot = clamp(b[2], 0, 25); rates.year = clamp(b[3], 0, 6000); } else rates.year = clamp(b[2], 0, 6000); }
        rates.source = `fitted from ${rows.length} sales in the last 12 months`;
      }
    }
  }
  return { pool, comps0, index, rates, useLot, famMatch };
}

export async function runCma(city: string, s: Subject, opts: { asOf?: string; skipActives?: boolean; cutoff?: string } = {}) {
  const sb = db();
  const fam = s.family;
  const ctx = await getContext(city, fam, opts.cutoff || "");
  const { pool, index, useLot, famMatch } = ctx;
  const rates: any = { ...ctx.rates };
  // cma-oldlot-v1: for an older house the lot is most of the value. The all-houses fit gave ~$3/sq ft of lot;
  // 2025-26 Nanaimo sales of pre-1965 houses put it near $11. Refit size + lot on older houses only.
  if (fam === "house" && s.year && s.year <= 1965 && s.lot && !opts.cutoff) {
    const old = (ctx.comps0 as any[]).filter((c) => c.days <= 365 && c.family === "house" && c.year && c.year <= 1965 && c.sqft && c.lot && c.lot >= 3000 && c.lot <= 40000);
    if (old.length >= 25) {
      const b = ols(old.map((c) => [c.sqft, c.lot]), old.map((c) => c.timePrice));
      if (b && b[2] > rates.lot) { rates.lot = clamp(b[2], rates.lot, 20); rates.source += `; lot rate refit on ${old.length} houses built 1965 or earlier`; }
    }
  }
  // asOf (backtests): only sales before that date count, and recency is measured from it
  const asOfMs = opts.asOf ? new Date(opts.asOf + "T12:00:00Z").getTime() : 0;
    // cma-selfcomp-v1: never use the home itself as a comp, even when its sale is under a different MLS number
  const homeKey = (a: any) => {
    const t = str(a).toLowerCase().replace(/#/g, " ").replace(/,/g, " ").split(/\s+/).filter(Boolean);
    const nums: string[] = []; let name = "";
    for (const w of t) { if (/^\d+[a-z]?$/.test(w) && !name) nums.push(w); else if (/^[a-z]/.test(w)) { name = w; break; } }
    return nums.length && name ? nums.join("-") + "|" + name : "";
  };
  const selfKey = homeKey(s.address);
  const sameHome = (c: any) => !!selfKey && homeKey(c.address) === selfKey;const comps0 = (ctx.comps0 as any[]).filter((c) => c.mls !== str(s.mls) && !sameHome(c) && (!opts.asOf || c.soldDate < opts.asOf))
    .map((c) => opts.asOf ? { ...c, days: Math.round((asOfMs - new Date(c.soldDate + "T12:00:00Z").getTime()) / DAY) } : c);

  // 5. Filter, widening until there are at least 5 comps
  const sameArea = (c: any) => !!(s.area && c.area && areaKey(c.area) === areaKey(s.area));
  let step = 0, picked: any[] = [];
  for (; step < STEPS.length; step++) {
    const st = STEPS[step];
    picked = comps0.filter((c) => {
      if (c.days > st.days) return false;
      if (fam !== "land" && s.sqft && c.sqft && Math.abs(c.sqft / s.sqft - 1) > st.sq) return false;
      if (fam !== "land" && s.sqft && !c.sqft) return false;
      if (s.beds && c.beds && Math.abs(c.beds - s.beds) > st.beds) return false;
      if (st.lot && useLot && s.lot && c.lot && (c.lot / s.lot > st.lot || s.lot / c.lot > st.lot)) return false;
      if (fam === "land" && s.lot && c.lot && Math.abs(Math.log(c.lot / s.lot)) > (step < 2 ? 0.7 : 1.2)) return false;
      if (!st.km) return true;
      // cma-area-reach-v1: 'same area' only stretches the radius 1.5x; a big rural area (Qualicum North) otherwise pulled in sales 9 km away
      if (s.lat && s.lng && c.lat && c.lng) { const d = km(s.lat, s.lng, c.lat, c.lng); return d <= st.km || (step < 2 && sameArea(c) && d <= st.km * 1.5); }
      return step < 2 ? sameArea(c) : true;
    });
    if (picked.length >= 5) break;
  }
  step = Math.min(step, STEPS.length - 1);
  // cma-layout-v1: townhouse/condo comps prefer the same layout (one-level/patio vs multi-level vs upper unit) and the same complex
  let lay: Map<string, any> | null = null;
  let sRow: any = null;
  if (fam !== "land" && hasCmaSales(city)) { // cma-view-v1: all types get view matching; layout stays townhouse/condo only
    try {
      const ids = [...new Set([str(s.mls), ...picked.map((c: any) => str(c.mls))].filter(Boolean))];
      const { data: lr } = await sb.from("cma_sales").select("mls_no, building_style, levels_in_unit, garage_spaces, unit_number, complex_name, view").in("mls_no", ids);
      lay = new Map((lr || []).map((r: any) => [str(r.mls_no), r]));
      sRow = lay.get(str(s.mls)) || (s.address ? (await cmaSalesFor(s.address, city))[0] : null) || null;
    } catch { lay = null; sRow = null; }
  }
  const layoutOf = (r: any) => {
    if (!r) return null;
    const st = str(r.building_style).toLowerCase();
    const lv = Number(r.levels_in_unit) || 0, gar = Number(r.garage_spaces) || 0;
    const unit = str(r.unit_number).replace(/\D/g, "");
    if (/patio|rancher|bungalow/.test(st)) return "single";
    if (lv >= 2) return "multi";
    if (lv === 1 && gar === 0) return "upper"; // cma-layout-v2: one level, no garage = stacked / apartment-style
    if (lv === 1) return "single";
    return null;
  };
  const LAYOUT_LABEL: Record<string, string> = { single: "One-level / patio", multi: "Multi-level", upper: "One-level, no garage (stacked)" };
  const sLay = lay && (fam === "townhouse" || fam === "condo") ? layoutOf(sRow) : null;
  const sComplex = sRow ? str(sRow.complex_name).toLowerCase() : "";
  if (lay && sLay) {
    const have = new Set(picked.map((c: any) => str(c.mls)));
    const cand = comps0.filter((c: any) => !have.has(str(c.mls)) && c.days <= 365 && c.family === fam && (!s.sqft || !c.sqft || Math.abs(c.sqft / s.sqft - 1) <= 0.3)
      && (!(s.lat && s.lng && c.lat && c.lng) || km(s.lat, s.lng, c.lat, c.lng) <= 10));
    if (cand.length) {
      try {
        const { data: lr2 } = await sb.from("cma_sales").select("mls_no, building_style, levels_in_unit, garage_spaces, unit_number, complex_name, view").in("mls_no", cand.map((c: any) => str(c.mls)).slice(0, 400));
        for (const r of lr2 || []) lay.set(str(r.mls_no), r);
        const d = (c: any) => (s.lat && s.lng && c.lat && c.lng ? km(s.lat, s.lng, c.lat, c.lng) : 99);
        const extra = cand.filter((c: any) => layoutOf(lay!.get(str(c.mls))) === sLay).sort((x: any, y: any) => d(x) - d(y)).slice(0, 8).map((c: any) => ({ ...c, layoutExtra: true }));
        picked = picked.concat(extra);
      } catch {}
    }
  }
  // 6. Adjust and weight each comp
  const cap = (v: number, p: number) => clamp(v, -0.15 * p, 0.15 * p);
  const comps = picked.map((c) => {
    const adj: { label: string; amount: number }[] = [];
    adj.push({ label: c.timeFactor === 1 ? "Time (no index change)" : `Time: ${index?.ticker} index since ${c.soldDate.slice(0, 7)} (${c.timeFactor >= 1 ? "+" : ""}${((c.timeFactor - 1) * 100).toFixed(1)}%)`, amount: c.timePrice - c.soldPrice });
    if (fam !== "land" && s.sqft && c.sqft && s.sqft !== c.sqft) adj.push({ label: `Size: ${Math.round(s.sqft - c.sqft).toLocaleString("en-CA")} sq ft × $${Math.round(rates.sqft)}`, amount: cap((s.sqft - c.sqft) * rates.sqft, c.timePrice) });
    if (useLot && s.lot && c.lot && Math.abs(s.lot - c.lot) > 500) adj.push({ label: `Lot: ${Math.round(s.lot - c.lot).toLocaleString("en-CA")} sq ft × $${rates.lot.toFixed(2)}`, amount: cap((s.lot - c.lot) * rates.lot, c.timePrice) });
    if (fam !== "land" && s.year && c.year && s.year !== c.year) adj.push({ label: `Age: built ${c.year} vs ${s.year} (${s.year - c.year > 0 ? "+" : ""}${s.year - c.year} yrs × $${Math.round(rates.year).toLocaleString("en-CA")})`, amount: fam === "townhouse" || fam === "condo" ? clamp((s.year - c.year) * rates.year, -0.05 * c.timePrice, 0.05 * c.timePrice) : cap((s.year - c.year) * rates.year, c.timePrice) });
    const adjusted = c.soldPrice + adj.reduce((t, a) => t + a.amount, 0);
    const gross = adj.slice(1).reduce((t, a) => t + Math.abs(a.amount), 0) / c.soldPrice;
    const distKm = s.lat && s.lng && c.lat && c.lng ? km(s.lat, s.lng, c.lat, c.lng) : null;
    const flags: string[] = [];
    let w = Math.exp(-c.days / 120);
    const sameLay = !!(lay && sLay && layoutOf(lay.get(str(c.mls))) === sLay);
    if (c.layoutExtra) flags.push("Same layout (searched wider)");
    w *= distKm != null ? 1 / (1 + (distKm / (sameLay ? 4 : 1.2)) ** 2) : sameArea(c) ? 0.7 : 0.35;
    w *= fam !== "land" && s.sqft && c.sqft ? Math.exp(-Math.abs(Math.log(c.sqft / s.sqft)) / 0.12) : 0.6;
    w *= fam !== "land" ? (s.year && c.year ? Math.exp(-Math.abs(s.year - c.year) / 20) : 0.8) : 1;
    w *= useLot ? (s.lot && c.lot ? Math.exp(-Math.abs(Math.log(c.lot / s.lot)) / 0.6) : 0.85) : 1;
    w *= s.beds && c.beds ? (s.beds === c.beds ? 1 : 0.75) : 0.85;
    if (s.waterfront != null && c.waterfront != null && s.waterfront !== c.waterfront) { w *= 0.3; flags.push(c.waterfront ? "Waterfront (subject isn't)" : "Not waterfront (subject is)"); }
    if (c.family !== fam) { w *= 0.6; flags.push(`Different type (${c.type})`); }
    if (lay) {
      const r = lay.get(str(c.mls)), cl = layoutOf(r);
      if (sLay && cl) { if (cl === sLay) w *= 1.6; else { w *= 0.5; flags.push(`Different layout (${LAYOUT_LABEL[cl]} vs ${LAYOUT_LABEL[sLay]})`); } }
      if (sComplex && r && str(r.complex_name).toLowerCase() === sComplex) { w *= 1.5; flags.push("Same complex"); }
      if (sRow && r) { const wv = (x: any) => /ocean|lake|river/i.test(str(x?.view)); const sv = wv(sRow), cv = wv(r); if (sv !== cv) { w *= 0.4; flags.push(cv ? "Water view (subject has none)" : "No water view (subject has one)"); } }
    }
    if (gross > 0.25) { w *= 0.5; flags.push(`Heavy adjustments (${Math.round(gross * 100)}%)`); }
    w *= Math.exp(-gross / 0.25);
    return { ...c, distKm: distKm == null ? null : Math.round(distKm * 10) / 10, adjustments: adj, adjusted: Math.round(adjusted), gross: Math.round(gross * 1000) / 10, weight: w, flags };
  }).sort((a, b) => b.weight - a.weight).slice(0, 15);
  const wSum = comps.reduce((t, c) => t + c.weight, 0) || 1;
  comps.forEach((c: any) => { c.weight = c.weight / wSum; c.w0 = c.weight; }); // w0: uncapped share, for cma-compare-v1
  // cma-weight-cap-v1: no single comp carries more than 35% (one close sale was setting the whole value)
  const CAP = 0.35;
  if (comps.length >= 3) for (let it = 0; it < 10; it++) {
    const over = comps.filter((c) => c.weight > CAP + 1e-9); if (!over.length) break;
    const extra = over.reduce((t, c) => t + c.weight - CAP, 0); over.forEach((c) => (c.weight = CAP));
    const rest = comps.filter((c) => c.weight < CAP - 1e-9), restSum = rest.reduce((t, c) => t + c.weight, 0);
    if (!restSum) break; rest.forEach((c) => (c.weight += extra * (c.weight / restSum)));
  }
  comps.forEach((c) => (c.weight = Math.round(c.weight * 1000) / 10));
  // cma-own-sale-v1: the subject's own sale in the last 2 years, moved to today by the index, blended into Likely on the page
  let ownSale: any = null;
  if (!opts.asOf && !opts.cutoff) {
    const cands = [s.lastSold, ...((s.history || []).slice(0, 1).map((h: any) => ({ price: h.price, date: h.date })))].filter((x: any) => x && num(x.price) && x.date);
    const o: any = cands.sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)))[0];
    if (o) {
      const days = Math.round((Date.now() - new Date(String(o.date).slice(0, 10) + "T12:00:00Z").getTime()) / DAY);
      if (days >= 0 && days <= 730) {
        const then = index ? Number(index.at(String(o.date).slice(0, 7))) : NaN;
        const tf = index && Number.isFinite(then) && then > 0 ? clamp(index.now / then, 0.8, 1.25) : 1;
        // cma-own-sale-v2: own sale is a light nudge, not half the answer (was 50%)
        const blend = days <= 365 ? 0.15 : 0.15 - 0.1 * (days - 365) / 365;
        ownSale = { price: Number(o.price), date: String(o.date).slice(0, 10), months: Math.round(days / 30.4), timeFactor: Math.round(tf * 1000) / 1000, adjusted: Math.round(Number(o.price) * tf), blend: Math.round(blend * 100) / 100 };
      }
    }
  }
  const sm0 = summarize(comps);
  const confidence = sm0 ? confidenceOf(sm0, fam, step > 0, s.waterfront, s.project) : { level: "low", reasons: ["No comps"], band: BANDS.low, core: CORE.low };
  const confidenceBase = JSON.parse(JSON.stringify(confidence)); // cma-live-conf-v1: the page re-runs the agree check on the ticked comps
  // cma-agree-v1: two independent reads (comps vs the home's own recent sale). Agreeing → one level more confident; far apart → say so.
  if (ownSale && sm0 && fam !== "mobile") {
    const k$ = (v: number) => "$" + Math.round(v / 1000).toLocaleString("en-CA") + "K";
    const gap = Math.abs(sm0.likely - ownSale.adjusted) / ((sm0.likely + ownSale.adjusted) / 2);
    ownSale.gap = Math.round(gap * 1000) / 10;
    const c: any = confidence; c.reasons = c.reasons || [];
    if (gap <= 0.05 && c.level !== "high") {
      c.level = c.level === "low" ? "medium" : "high"; c.band = BANDS[c.level]; c.core = CORE[c.level];
      c.reasons.unshift(`Comps (${k$(sm0.likely)}) and this home's own sale (${k$(ownSale.adjusted)} today) agree within ${ownSale.gap}%, so confidence is raised one level`);
    } else if (gap > 0.15) {
      c.reasons.unshift(`Wide range: the comps (${k$(sm0.likely)}) and this home's own sale (${k$(ownSale.adjusted)} today) disagree by ${Math.round(gap * 100)}%. Check the size and condition, or untick comps that don't fit`);
    }
  }

  // 7. Competition: active listings like the subject
  if (opts.skipActives) return { subject: s, criteria: STEPS[step].label, widened: step > 0, poolSize: pool.length, index: null, rates, comps, actives: [], activeCount: 0, areas: [], confidence };
  const keys = [city, city.replace(/-/g, " ")];
  const actRaw = await pageAll((a, b) => sb.from("listing_rows").select(ROW_COLS).eq("status", "A").or(keys.map((k) => `normalized_city.ilike."${k}"`).join(",")).range(a, b));
  // cma-active-lot-v1: on a big lot (half an acre or more) the land comes first: competition must sit on a similar-sized lot
  // (a third to 3x the subject's), searched wider (12 km, size +-40%) because acreages sit outside the neighbourhoods.
  const bigLot = useLot && fam !== "land" && !!s.lot && s.lot >= 21780;
  const actPass = (lotFirst: boolean) => { const seenA = new Set<string>(); return actRaw.filter((r: any) => {
    const k = str(r.mls_number); if (!k || seenA.has(k) || k === str(s.mls)) return false; seenA.add(k);
    if (!famMatch(r.normalized_type) || !num(r.price)) return false;
    if (lotFirst) { const l = lotOf(r); if (!l || l < s.lot! / 3 || l > s.lot! * 3) return false; }
    if (fam !== "land" && s.sqft && (!num(r.sqft) || Math.abs(num(r.sqft)! / s.sqft - 1) > (lotFirst ? 0.4 : 0.25))) return false;
    if (lotFirst) return !(s.lat && s.lng && num(r.lat) && Number(r.lng)) || km(s.lat, s.lng, Number(r.lat), Number(r.lng)) <= 12;
    if (s.lat && s.lng && num(r.lat) && Number(r.lng)) return km(s.lat, s.lng, Number(r.lat), Number(r.lng)) <= 3 || (!!s.area && areaKey(r.normalized_area || r.area) === areaKey(s.area));
    return !s.area || areaKey(r.normalized_area || r.area) === areaKey(s.area);
  }); };
  let actSel = bigLot ? actPass(true) : [];
  const lotFirst = actSel.length >= 2;
  if (!lotFirst) actSel = actPass(false);
  const actives = actSel.map((r: any) => ({ mls: r.mls_number, address: cleanAddr(r.address), area: r.normalized_area || r.area, price: num(r.price), sqft: num(r.sqft), beds: num(r.beds), year: num(r.year_built), listedAt: r.listed_at, image: imgUrl(r.image_url, "small"), lot: lotOf(r), lat: num(r.lat), lng: Number.isFinite(Number(r.lng)) && Number(r.lng) !== 0 ? Number(r.lng) : null }))
    // cma-active-lot-v1: big lot -> closest lot size first; otherwise by price
    .sort((a: any, b: any) => bigLot && !lotFirst ? Math.abs(Math.log((a.lot || 1) / s.lot!)) - Math.abs(Math.log((b.lot || 1) / s.lot!)) : (a.price || 0) - (b.price || 0))
    // cma-active-band-v1: competition = similar homes at a similar price (60%-150% of the comps' middle), so a $610K home on its own land doesn't sit next to a $300K park mobile
    .filter((a: any) => {
      const adj = (comps || []).map((c: any) => Number(c.adjusted) || 0).filter((v: number) => v > 0).sort((x: number, y: number) => x - y);
      if (!adj.length || !a.price) return true;
      const mid = adj[Math.floor(adj.length / 2)];
      return a.price >= mid * 0.6 && a.price <= mid * 1.5;
    });

  const areas = [...new Set(comps0.map((c) => areaKey(c.area)).filter(Boolean))].sort();
  return {
    subject: s, criteria: STEPS[step].label, widened: step > 0, poolSize: pool.length,
    index: index ? { ticker: index.ticker, asOf: index.asOf } : null,
    rates: { source: rates.source, sqft: Math.round(rates.sqft), lot: Math.round(rates.lot * 100) / 100, year: Math.round(rates.year), medianPpsf: rates.ppsf },
    comps, actives: actives.slice(0, 12), activeCount: actives.length, areas, confidence,
    projectKind: projectKind(s.project), autoCondition: autoConditionFor(s), ownSale,
    confidenceBase, confLevels: { band: BANDS, core: CORE },
  };
}

/** cma-since-v1: what a past purchase price would be worth today, moved by the city's sold index. */
// cma-byprice-v1: plain median sale price, then vs now, from the same Matrix sales. Same trailing window as the $/sq ft index.
async function medianPriceMove(city: string, sub: string, month: string, asOf: string) {
  const reg = cmaRegion(city); if (!reg) return null;
  const span = /detached/i.test(sub) ? 3 : 12;
  const win = (m: string) => { const e = new Date(m + "-01T00:00:00Z"); e.setUTCMonth(e.getUTCMonth() + 1); const s = new Date(e); s.setUTCMonth(s.getUTCMonth() - span); return [iso(s), iso(e)]; };
  const med = async (m: string) => {
    const [a, b] = win(m);
    const rows = await pageAll((x, y) => db().from("cma_sales").select("price_sold").ilike("sub_area", `${reg.prefix} %`).eq("property_sub_type", sub).gte("date_sold", a).lt("date_sold", b).range(x, y));
    const v = rows.map((r: any) => Number(r.price_sold)).filter((n) => n > 10000).sort((p, q) => p - q);
    if (v.length < (span === 3 ? 10 : 15)) return null;
    return { median: v.reduce((s, x) => s + x, 0) / v.length, n: v.length }; // cma-byprice-v2: average sale price (field name kept)
  };
  const [then, now] = await Promise.all([med(month), med(asOf)]);
  if (!then || !now) return null;
  return { then: Math.round(then.median), now: Math.round(now.median), nThen: then.n, nNow: now.n, factor: now.median / then.median };
}

export async function valueSince(city: string, family: Family, month: string, price: number) {
  const index = await loadIndex(city, family === "other" || family === "multi" ? "house" : family);
  // cma-history-v1: before the sold index starts (or no index), use the cma_sales $/sq ft index back to 2009
  // cma-since-match-v1: use the same $/sq ft index as the sale-history table whenever it exists, so the two figures agree
  if (hasCmaSales(city) && SUBTYPE[family === "other" ? "house" : family]) {
    const sub = SUBTYPE[family === "other" ? "house" : family], li = await cmaIndex(sub, [month], city), then = li?.at(month);
    if (li && then) {
      const f = li.now / then;
      const mp = await medianPriceMove(city, sub, month, li.asOf).catch(() => null);
      const byPrice = mp ? { ...mp, value: Math.round((price * mp.factor) / 1000) * 1000, change: Math.round((mp.factor - 1) * 1000) / 10 } : null;
      return { ticker: `${cmaRegion(city)?.label} ${sub} $/sq ft`, first: cmaRegion(city)?.first, asOf: li.asOf, month, price, factor: f, value: Math.round((price * f) / 1000) * 1000, change: Math.round((f - 1) * 1000) / 10, byPrice };
    }
  }
  if (!index) return { error: "No sold index for this city." };
  if (month < index.first) return { error: `The index only goes back to ${index.first}.`, first: index.first };
  const then = index.at(month), f = index.now / then;
  return { ticker: index.ticker, first: index.first, asOf: index.asOf, month, price, factor: f, value: Math.round((price * f) / 1000) * 1000, change: Math.round((f - 1) * 1000) / 10 };
}

export async function cityAreas(city: string) {
  const sb = db();
  const since = iso(new Date(Date.now() - 730 * DAY));
  const rows = await pageAll((a, b) => sb.from("sold_listings").select("normalized_area").or(groupOr(city)).gte("sold_date", since).range(a, b));
  return [...new Set(rows.map((r: any) => areaKey(r.normalized_area)).filter(Boolean))].sort();
}

// cma-confidence-v1: range bands from the Nanaimo backtest (Nov 2026, ~680 sales over 180 days).
// Each pair is the 10th and 90th percentile of sold ÷ estimate at that confidence level, so about 80% of sales land inside.
const BANDS: Record<string, [number, number]> = { high: [0.87, 1.15], medium: [0.81, 1.16], low: [0.77, 1.37], mobile: [0.69, 1.45] };
// Middle half (25th-75th percentile): where half of sales landed. Shown as the headline range.
const CORE: Record<string, [number, number]> = { high: [0.945, 1.076], medium: [0.905, 1.065], low: [0.851, 1.147], mobile: [0.8, 1.09] };
const TIER: Record<string, [number, number]> = { multi: [400_000, 2_000_000], house: [350_000, 1_500_000], condo: [220_000, 800_000], townhouse: [300_000, 900_000], mobile: [150_000, 550_000], land: [0, Infinity], other: [0, Infinity] };

export function confidenceOf(sm: { likely: number; spread: number; n: number }, fam: Family, widened: boolean, waterfront?: boolean | null, project?: string[]) {
  const low: string[] = [], med: string[] = [];
  const pk = projectKind(project);
  if (pk === "fixer") low.push("Listing reads as a fixer; in testing, finished-home comps overvalued these by about 20-30%");
  else if (pk === "development") low.push("Listing is marketed on land or development potential; comps can miss that in either direction");
  if (fam === "mobile") low.push("Mobile homes are hard to value from comps (park, pad fees and age vary a lot)");
  if (fam === "multi") med.push("Multi-family values follow the rents and suites as much as the comps; check the income too"); // cma-multi-v1
  if (widened) low.push("Not enough close matches, so the search was widened");
  if (sm.n < 6) low.push(`Only ${sm.n} comps`);
  else if (sm.n < 10) med.push(`${sm.n} comps`);
  if (sm.spread > 0.35) low.push("Comps disagree a lot on price");
  else if (sm.spread > 0.2) med.push("Comps are spread out on price");
  const [lo, hi] = TIER[fam] || [0, Infinity];
  if (sm.likely > hi) low.push("Upper-end home; few true comparables");
  if (sm.likely < lo) low.push("Low-end price; condition drives value");
  if (waterfront) low.push("Waterfront; comps rarely match");
  const level = low.length ? "low" : med.length ? "medium" : "high";
  const key = fam === "mobile" ? "mobile" : level;
  return { level, reasons: low.length ? low : med, band: BANDS[key], core: CORE[key] };
}

/** Same summary the page shows: weighted 20th / 50th / 80th percentile of adjusted prices. */
export function summarize(comps: { adjusted: number; weight: number }[]) {
  const s = comps.map((c) => ({ v: c.adjusted, w: Math.max(c.weight, 0.1) })).sort((a, b) => a.v - b.v);
  if (!s.length) return null;
  const tot = s.reduce((t, x) => t + x.w, 0);
  const pct = (p: number) => { let acc = 0; for (const x of s) { acc += x.w; if (acc / tot >= p) return x.v; } return s[s.length - 1].v; };
  // cma-trimmed-v1: Likely = weighted average of the middle 80% of the weight (backtest Nov 2026, 158 Nanaimo houses:
  // typical miss 8.3% vs 8.8% for the middle value; within 10%: 59.5% vs 56.3%)
  let acc = 0, sum = 0, wsum = 0; const lo = 0.1 * tot, hi = 0.9 * tot;
  for (const x of s) { const a = acc, b = acc + x.w; acc = b; const keep = Math.max(0, Math.min(b, hi) - Math.max(a, lo)); sum += x.v * keep; wsum += keep; }
  const likely = wsum ? sum / wsum : pct(0.5);
  return { likely, spread: (pct(0.8) - pct(0.2)) / likely, n: s.length };
}

/** cma-backtest-v1: value each recent sale using only earlier sales, and compare with what it sold for. Read-only. */
export async function backtest(city: string, fam: Family, days = 90, includeRows = false, blind = false) {
  const cutoff = blind ? iso(new Date(Date.now() - days * DAY)) : "";
  const ctx = await getContext(city, fam);
  const subjects = (ctx.comps0 as any[]).filter((c) => c.days <= days && c.family === fam && (fam === "land" || c.sqft));
  const rows: any[] = [];
  for (const c of subjects) {
    const s: Subject = { mls: c.mls, address: c.address, type: c.type, family: fam, area: c.area, sqft: c.sqft, beds: c.beds, year: c.year, lot: c.lot, lat: c.lat, lng: c.lng, waterfront: c.waterfront, project: c.project };
    const r = await runCma(city, s, { asOf: c.soldDate, skipActives: true, cutoff });
    const sm = summarize(r.comps);
    if (!sm) continue;
    // compare like with like: both in the sale month's money
    const back = 1 / c.timeFactor, pred = sm.likely * back, cf = (r as any).confidence;
    rows.push({ project: (c.project || []).length > 0, terms: c.project || [], year: c.year, level: cf.level, spread: Math.round(sm.spread * 1000) / 1000, wf: !!c.waterfront, likelyNow: Math.round(sm.likely), mls: c.mls, address: c.address, area: c.area, soldDate: c.soldDate, sold: c.soldPrice, predicted: Math.round(pred), lo: Math.round(pred * cf.band[0]), hi: Math.round(pred * cf.band[1]), err: pred / c.soldPrice - 1, comps: r.comps.length, widened: r.widened });
  }
  const abs = rows.map((r) => Math.abs(r.err)).sort((a, b) => a - b);
  const share = (f: (r: any) => boolean) => rows.length ? Math.round((rows.filter(f).length / rows.length) * 1000) / 10 : 0;
  const pctl = (p: number) => abs.length ? Math.round(abs[Math.min(abs.length - 1, Math.floor(p * abs.length))] * 1000) / 10 : null;
  return {
    city, family: fam, days, blind, rateFitBefore: cutoff || null, tested: rows.length,
    medianMissPct: pctl(0.5), p80MissPct: pctl(0.8),
    biasPct: rows.length ? Math.round((median(rows.map((r) => r.err)) || 0) * 1000) / 10 : null,
    within5Pct: share((r) => Math.abs(r.err) <= 0.05), within10Pct: share((r) => Math.abs(r.err) <= 0.1),
    insideRangePct: share((r) => r.sold >= r.lo && r.sold <= r.hi),
    widenedPct: share((r) => r.widened),
    byLevel: Object.fromEntries(["high", "medium", "low"].map((lv) => { const g = rows.filter((r) => r.level === lv); const a = g.map((r) => Math.abs(r.err)).sort((x, y) => x - y); return [lv, { n: g.length, medianMissPct: a.length ? Math.round(a[Math.floor(a.length / 2)] * 1000) / 10 : null, insideRangePct: g.length ? Math.round((g.filter((r) => r.sold >= r.lo && r.sold <= r.hi).length / g.length) * 1000) / 10 : null }]; })),
    rows: includeRows ? rows.map((r) => ({ ...r, err: Math.round(r.err * 10000) / 10000 })) : undefined,
    worst: [...rows].sort((a, b) => Math.abs(b.err) - Math.abs(a.err)).slice(0, 12).map((r) => ({ ...r, err: Math.round(r.err * 1000) / 10 })),
  };
}

/** cma-compare-v1: backtest several ways of turning the comps into one number, on the same sales. Read-only. */
export async function compareMethods(city: string, fam: Family, days = 90) {
  const ctx = await getContext(city, fam);
  const subjects = (ctx.comps0 as any[]).filter((c) => c.days <= days && c.family === fam && (fam === "land" || c.sqft));
  const capW = (ws: number[], cap: number) => {
    const w = ws.slice(); if (!cap || w.length < 3) return w;
    for (let it = 0; it < 10; it++) {
      const over = w.map((x, i) => (x > cap + 1e-9 ? i : -1)).filter((i) => i >= 0); if (!over.length) break;
      let extra = 0; over.forEach((i) => { extra += w[i] - cap; w[i] = cap; });
      const rest = w.map((x, i) => (x < cap - 1e-9 ? i : -1)).filter((i) => i >= 0), rs = rest.reduce((t, i) => t + w[i], 0);
      if (!rs) break; rest.forEach((i) => (w[i] += extra * (w[i] / rs)));
    }
    return w;
  };
  const est = (vals: number[], ws: number[], how: string) => {
    const s = vals.map((v, i) => ({ v, w: Math.max(ws[i], 0.001) })).sort((a, b) => a.v - b.v), tot = s.reduce((t, x) => t + x.w, 0);
    if (how === "mean") return s.reduce((t, x) => t + x.v * x.w, 0) / tot;
    if (how === "median") { let acc = 0; for (const x of s) { acc += x.w; if (acc / tot >= 0.5) return x.v; } return s[s.length - 1].v; }
    // trimmed: weighted mean of the middle 80% of the weight
    let acc = 0, sum = 0, wsum = 0; const lo = 0.1 * tot, hi = 0.9 * tot;
    for (const x of s) { const a = acc, b = acc + x.w; acc = b; const keep = Math.max(0, Math.min(b, hi) - Math.max(a, lo)); sum += x.v * keep; wsum += keep; }
    return wsum ? sum / wsum : est(vals, ws, "median");
  };
  const variants: { name: string; how: string; cap: number; same?: boolean }[] = [];
  for (const how of ["median", "trimmed", "mean"]) for (const cap of [0, 0.35, 0.25]) variants.push({ name: `${how === "median" ? "middle value" : how === "trimmed" ? "average of middle 80%" : "plain average"} · ${cap ? "cap " + cap * 100 + "%" : "no cap"}`, how, cap });
  // cma-compare-v2: townhouses also take condo comps (and condos townhouse comps); test leaving the other type out
  if (fam === "townhouse" || fam === "condo") for (const how of ["trimmed", "median"]) variants.push({ name: `${how === "trimmed" ? "average of middle 80%" : "middle value"} · cap 35% · same type only`, how, cap: 0.35, same: true });
  const errs: number[][] = variants.map(() => []);
  for (const c of subjects) {
    const s: Subject = { mls: c.mls, address: c.address, type: c.type, family: fam, area: c.area, sqft: c.sqft, beds: c.beds, year: c.year, lot: c.lot, lat: c.lat, lng: c.lng, waterfront: c.waterfront, project: c.project };
    const r: any = await runCma(city, s, { asOf: c.soldDate, skipActives: true });
    if (!r.comps?.length) continue;
    variants.forEach((v, i) => {
      const cs = v.same ? r.comps.filter((x: any) => x.family === fam) : r.comps; if (!cs.length) return;
      const vals = cs.map((x: any) => x.adjusted), w0 = cs.map((x: any) => x.w0 ?? x.weight / 100);
      const pred = est(vals, capW(w0, v.cap), v.how) / c.timeFactor; errs[i].push(pred / c.soldPrice - 1);
    });
  }
  const out = variants.map((v, i) => {
    const e = errs[i], a = e.map(Math.abs).sort((x, y) => x - y), n = a.length, pc = (x: number) => Math.round(x * 1000) / 10;
    return { method: v.name, tested: n, typicalMissPct: n ? pc(a[Math.floor(n / 2)]) : null, missFor80PctOfSales: n ? pc(a[Math.min(n - 1, Math.floor(0.8 * n))]) : null,
      biasPct: n ? pc(median(e) || 0) : null, within5Pct: n ? pc(e.filter((x) => Math.abs(x) <= 0.05).length / n) : null, within10Pct: n ? pc(e.filter((x) => Math.abs(x) <= 0.1).length / n) : null };
  }).sort((a, b) => (a.typicalMissPct ?? 99) - (b.typicalMissPct ?? 99));
  return { city, family: fam, days, note: "Each recent sale valued using only earlier sales. Lower miss is better; bias below 0 = tool too low. Current setting: average of middle 80% · cap 35%.", results: out };
}

/** cma-blind-v1: what the CMA would have said about one sold home using only sales from before it sold. */
export async function blindValue(city: string, mls: string) {
  for (const fam of ["house", "condo", "townhouse", "mobile"] as Family[]) {
    const ctx = await getContext(city, fam);
    const c = (ctx.comps0 as any[]).find((x) => x.mls === mls && x.family === fam);
    if (!c) continue;
    let project = c.project || [];
    if (!project.length) { // sold records keep only 400 chars of description; the listing record has it all
      const { data: lr } = await db().from("listing_rows").select("description").eq("mls_number", mls).limit(1);
      project = projectTerms(lr?.[0]?.description);
    }
    const s: Subject = { mls: c.mls, address: c.address, type: c.type, family: fam, area: c.area, sqft: c.sqft, beds: c.beds, year: c.year, lot: c.lot, lat: c.lat, lng: c.lng, waterfront: c.waterfront, project };
    const r: any = await runCma(city, s, { asOf: c.soldDate, skipActives: true });
    const sm = summarize(r.comps);
    if (!sm) return { error: "Not enough earlier sales to value this one blind." };
    const pred = (sm.likely / c.timeFactor) * (1 + autoConditionFor(s) / 100); // what the tool would have shown, auto condition included
    return { mls, sold: c.soldPrice, soldDate: c.soldDate, estimate: Math.round(pred / 1000) * 1000, errPct: Math.round((pred / c.soldPrice - 1) * 1000) / 10, confidence: r.confidence?.level, comps: r.comps.length };
  }
  return { error: "This sale isn't in the cached sold data." };
}

/** sold-pitch-v1: value a home that has sold, using only sales from before it, in sale-date dollars (for "how did the tool do?" pitches). */
export async function blindCma(city: string, mls: string) {
  for (const fam of ["house", "condo", "townhouse", "mobile"] as Family[]) {
    const ctx = await getContext(city, fam);
    const c = (ctx.comps0 as any[]).find((x) => x.mls === mls && x.family === fam);
    if (!c) continue;
    let project = c.project || [];
    if (!project.length) { const { data: lr } = await db().from("listing_rows").select("description").eq("mls_number", mls).limit(1); project = projectTerms(lr?.[0]?.description); }
    const s: any = { mls: c.mls, address: c.address, type: c.type, family: fam, area: c.area, sqft: c.sqft, beds: c.beds, baths: c.baths, year: c.year, lot: c.lot, lat: c.lat, lng: c.lng, waterfront: c.waterfront, project, image: c.image, status: "S", listPrice: c.listPrice, lastSold: { price: c.soldPrice, date: c.soldDate } };
    const r: any = await runCma(city, s, { asOf: c.soldDate, skipActives: true });
    if (!r?.comps?.length) return { error: "Not enough earlier sales to value this one blind." };
    const tf = Number(c.timeFactor) || 1;
    r.comps = r.comps.map((x: any) => ({ ...x, adjusted: Math.round(x.adjusted / tf) }));
    return { cma: r, subject: s, sold: { price: c.soldPrice, date: c.soldDate } };
  }
  return { error: "This sale isn't in the cached sold data (last two years)." };
}

/** cma-suggest-v1: address type-ahead from the cache (listings + sales), this city's group first. */
export async function suggestAddresses(city: string, q: string) {
  const sb = db();
  const addr = str(q).replace(/[%,]/g, " ").replace(/\s+/g, " ").trim();
  if (addr.length < 3) return [];
  const pattern = `%${addr.split(" ").join("%")}%`;
  const group = cityGroup(city);
  const [{ data: lr }, sold] = await Promise.all([
    sb.from("listing_rows").select("address, mls_number, normalized_area, area, city, normalized_city, status, listed_at").ilike("address", pattern).order("listed_at", { ascending: false }).limit(20),
    sb.from("sold_listings").select("address, mls_number, normalized_area, raw_area, city, sold_date, sold_price").ilike("address", pattern).order("sold_date", { ascending: false }).limit(10).then((r: any) => r.data || [], () => []),
  ]);
  const out: any[] = [], seen = new Set<string>();
  const add = (o: any) => {
    const k = lc(o.address).replace(/\s+/g, " "), m = "mls:" + str(o.mls);
    if (!k) return;
    if (seen.has(m)) { const prev = out.find((x) => str(x.mls) === str(o.mls)); if (prev && /^sold/.test(o.status)) prev.status += " · " + o.status; return; }
    if (seen.has(k)) return;
    seen.add(k); seen.add(m); out.push(o);
  };
  const inGroup = (c: any) => group.includes(areaKey(c));
  // cma-fe-v2: this city's listings first, then its cma_sales history (the only sold data for Fernie), then everything else
  const reg = cmaRegion(city);
  const cs: any[] = reg ? await sb.from("cma_sales").select("address, mls_no, sub_area, city, date_sold").ilike("address", pattern).ilike("sub_area", `${reg.prefix} %`).order("date_sold", { ascending: false }).limit(10).then((r: any) => r.data || [], () => []) : [];
  const lrRow = (r: any) => add({ address: cleanAddr(r.address), mls: r.mls_number, area: r.normalized_area || r.area, city: r.city, status: r.status === "A" ? "active" : "listed before" });
  const lrIn = (lr || []).filter((r: any) => inGroup(r.normalized_city) || inGroup(r.city)), lrOut = (lr || []).filter((r: any) => !(inGroup(r.normalized_city) || inGroup(r.city)));
  lrIn.forEach(lrRow);
  for (const r of cs) add({ address: cleanAddr(r.address), mls: r.mls_no, byAddress: true, area: str(r.sub_area).replace(/^\S+\s/, ""), city: r.city, status: `sold ${String(r.date_sold || "").slice(0, 7)}` });
  lrOut.forEach(lrRow);
  for (const r of sold as any[]) add({ address: cleanAddr(r.address), mls: r.mls_number, area: r.normalized_area || r.raw_area, city: r.city, status: `sold ${String(r.sold_date || "").slice(0, 7)}` });
  return out.slice(0, 8);
}

// home-worth-funnel v1: recent sales near a point (same merged Matrix + Repliers pool the CMA uses), for neighbourhood update emails
export async function soldNear(city: string, family: Family, lat: number, lng: number, sinceIso: string, maxKm = 1.5) {
  const ctx: any = await getContext(city, family);
  return (ctx.comps0 as any[])
    .filter((c) => c.lat && c.lng && c.soldDate >= sinceIso && (c.family === family || (family === "condo" && c.family === "townhouse") || (family === "townhouse" && c.family === "condo")))
    .map((c) => ({ ...c, distKm: km(lat, lng, c.lat, c.lng) }))
    .filter((c) => c.distKm <= maxKm)
    .sort((a, b) => (a.soldDate < b.soldDate ? 1 : -1));
}
