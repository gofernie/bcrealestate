// site-focus-v1: specialist sites. A site can be narrowed to certain areas, home types or features (sites.focus).
// Middleware works out the focus once per request; the fetch patch in serverTiming.ts then adds it to every listing and
// area lookup made while that page or API is built. Pages don't filter anything themselves, and a site with no focus is untouched.
// Try one locally without saving it:  ?focus=area:upper-lantzville,lower-lantzville;place:Lantzville   (?focus=off to stop)
import { AsyncLocalStorage } from "node:async_hooks";

export type SiteFocus = { areas: string[]; types: string[]; waterfront: boolean; water: string; view: boolean; minAcres: number; place: string };

export const FOCUS_TYPES: Record<string, { label: string; noun: string; page: string; rows: string[] }> = {
  house: { label: "Homes", noun: "houses", page: "homes", rows: ["house", "houses", "home", "homes"] },
  condo: { label: "Condos", noun: "condos", page: "condos", rows: ["condo", "condos", "apartment"] },
  townhouse: { label: "Townhomes", noun: "townhomes", page: "townhomes", rows: ["townhouse", "townhouses", "townhome", "townhomes"] },
  mobile: { label: "Mobile homes", noun: "mobile homes", page: "mobile-homes", rows: ["mobile", "mobiles", "mobile-home", "mobile-homes", "manufactured"] },
  land: { label: "Lots / land", noun: "lots", page: "land", rows: ["land", "lot", "lots"] },
};

/** Kinds of waterfront, as stored in listing_rows.waterfront_type. "" = any water. */
export const FOCUS_WATER: Record<string, string> = { oceanfront: "Oceanfront only", lakefront: "Lakefront only", riverfront: "Riverfront only" };

const slug = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const list = (v: unknown) => (Array.isArray(v) ? v : []).map(slug).filter(Boolean);

/** Cleans a saved focus. Returns null when it doesn't narrow anything, i.e. a normal city site. */
export function parseFocus(raw: any): SiteFocus | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const f: SiteFocus = {
    areas: [...new Set(list(raw.areas))],
    types: [...new Set(list(raw.types))].filter((t) => FOCUS_TYPES[t]),
    waterfront: raw.waterfront === true,
    water: raw.waterfront === true && FOCUS_WATER[raw.water] ? String(raw.water) : "",
    view: raw.view === true,
    minAcres: Math.max(0, Math.min(1000, Number(raw.minAcres) || 0)),
    place: String(raw.place || "").replace(/[<>]/g, "").trim().slice(0, 60),
  };
  return f.areas.length || f.types.length || f.waterfront || f.view || f.minAcres ? f : null;
}

const store = new AsyncLocalStorage<{ focus: SiteFocus | null }>();
export const focusReady = () => !!store.getStore();
export const currentFocus = (): SiteFocus | null => store.getStore()?.focus || null;
export const runWithFocus = <T,>(focus: SiteFocus | null, fn: () => T): T => store.run({ focus }, fn);
/** For figures that describe the whole city (market stats), where narrowed counts would be wrong. */
export const withoutFocus = <T,>(fn: () => T): T => store.run({ focus: null }, fn);
/** Goes in front of in-memory cache keys, so a specialist site never shares rows with a city site. */
export const focusKey = () => { const f = currentFocus(); return f ? "focus:" + JSON.stringify(f) + "|" : ""; };
export const NO_FOCUS_HEADER = "x-no-focus";

const quoted = (v: string[]) => v.map((x) => `"${x}"`).join(",");

function listingClause(f: SiteFocus): string {
  const c: string[] = [];
  if (f.areas.length) c.push(`normalized_area.in.(${quoted([...new Set(f.areas.flatMap((a) => [a, a.replace(/-/g, " ")]))])})`);
  if (f.types.length) c.push(`normalized_type.in.(${quoted(f.types.flatMap((t) => FOCUS_TYPES[t].rows))})`);
  if (f.waterfront) c.push("waterfront.is.true");
  if (f.water) c.push(`waterfront_type.eq.${f.water}`);
  if (f.view) c.push("view_type.not.is.null");
  if (f.minAcres) {
    c.push(`or(lot_size_acres.gte.${f.minAcres},lot_size_sqft.gte.${Math.round(f.minAcres * 43560)})`);
    // a condo or townhome's lot size is the whole complex's land
    if (!f.types.length) c.push(`normalized_type.not.in.(${quoted([...FOCUS_TYPES.condo.rows, ...FOCUS_TYPES.townhouse.rows])})`);
  }
  return `(${c.join(",")})`;
}

/** The same request with the focus added. Lookups of particular homes (by MLS number, address or agent) are left alone. */
export function focusedUrl(url: string, method: string, headers?: any): string {
  const f = currentFocus();
  if (!f || (method !== "GET" && method !== "HEAD")) return url;
  const table = url.match(/\/rest\/v1\/(listing_rows|area_boundaries|intent_pages)(?=\?|$)/)?.[1];
  if (!table) return url;
  if (headers && new Headers(headers).has(NO_FOCUS_HEADER)) return url;
  const u = new URL(url), q = u.searchParams;
  if (table === "area_boundaries") {
    if (!f.areas.length) return url;
    q.append("area_slug", `in.(${quoted(f.areas)})`);
    return u.href;
  }
  if (table === "intent_pages") {
    const off = Object.values(FOCUS_TYPES).map((t) => t.page).filter((p) => !focusAllowsPage(p));
    if (!off.length) return url;
    q.append("slug", `not.in.(${quoted(off)})`); // no menu, footer or popular-search links to home types the site doesn't cover
    return u.href;
  }
  if (["id", "mls_number", "address", "raw", "listing_brokerage"].some((k) => q.getAll(k).some((v) => /^(eq|in|ilike|like|cs)\./.test(v)))) return url;
  if (/(^|[(,])(id|mls_number)\.(eq|in)\./.test(q.getAll("or").join(","))) return url;
  if (q.get("select") === "normalized_city") return url; // "is this a real city?" checks
  // Lantzville homes belong to the Nanaimo market but are filed under their own town, and some lookups only ask for "nanaimo"
  const city = q.getAll("normalized_city").join();
  if (/nanaimo/i.test(city) && !/lantzville/i.test(city)) q.set("normalized_city", 'in.("nanaimo","lantzville")');
  q.append("and", listingClause(f));
  return u.href;
}

/** False for a home type the site doesn't cover. */
export const focusAllowsType = (type: string) => { const f = currentFocus(); return !f || !f.types.length || f.types.includes(type); };
export const focusAllowsPage = (page: string) => { const t = Object.keys(FOCUS_TYPES).find((k) => FOCUS_TYPES[k].page === page); return !t || focusAllowsType(t); };

/** Wording: { place: "Lantzville", noun: "waterfront homes" }. A plain area focus keeps the standard "homes". */
export function focusWords(cityTitle: string, f: SiteFocus | null = currentFocus()): { place: string; noun: string; plain: boolean } {
  if (!f) return { place: cityTitle, noun: "homes", plain: true };
  const place = f.place || (f.areas.length === 1 ? f.areas[0].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : cityTitle);
  const types = f.types.map((t) => FOCUS_TYPES[t].noun);
  const what = types.length > 1 ? types.slice(0, -1).join(", ") + " and " + types.at(-1) : types[0] || (f.minAcres && !f.waterfront && !f.view ? "acreages" : "homes");
  const noun = [f.waterfront ? f.water || "waterfront" : f.view ? "view" : "", f.minAcres && what !== "acreages" ? "acreage" : "", what].filter(Boolean).join(" ");
  return { place, noun, plain: noun === "homes" };
}

/** The feature a specialist site is about: "oceanfront", "waterfront", "view", "acreage". "" for a site that is only narrowed to areas or home types. */
export const focusFeature = (f: SiteFocus | null = currentFocus()): string => (!f ? "" : f.waterfront ? f.water || "waterfront" : f.view ? "view" : f.minAcres ? "acreage" : "");

// ---- which focus applies to this request

// Screens and APIs about the agent's whole business (admin, CMA, buyers' own homes) are never narrowed.
const SKIP_PAGE = /^\/(admin|report|shortlists|listings|portal|press|login|logout|crm-demo|reset-password|account|unsubscribe|_astro|_image)(\/|$)/;
const FOCUS_API = /^\/api\/(home-listings|finder|listing-filters|intent-match-count|price-game|demo-chat|greater-victoria-listings)\/?$/;

/** nanaimomobiles.com only ever covers mobile homes, whether or not the setting is on in admin. */
const BUILT_IN: Record<string, SiteFocus | null> = { "nanaimomobiles.com": parseFocus({ types: ["mobile"] }) };

/** The focus of a site row, for admin previews of its public pages. */
export const focusOfSite = (site: any): SiteFocus | null => parseFocus(site?.focus) || BUILT_IN[String(site?.domain || "").trim().toLowerCase().replace(/^www\./, "")] || null;

export class FocusUnknown extends Error {}
let saved: { at: number; byDomain: Map<string, SiteFocus> } | null = null;
async function savedFocus(domain: string): Promise<SiteFocus | null> {
  if (!saved || Date.now() - saved.at > 60_000) {
    try {
      const key = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;
      const r = await fetch(`${import.meta.env.PUBLIC_SUPABASE_URL}/rest/v1/sites?select=domain,focus&focus=not.is.null`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (!r.ok && r.status !== 400) throw new Error("status " + r.status); // 400 = the focus column isn't there yet, so no site has one
      const rows: any = r.ok ? await r.json() : null;
      const byDomain = Array.isArray(rows) ? new Map<string, SiteFocus>() : saved?.byDomain || new Map<string, SiteFocus>();
      for (const s of Array.isArray(rows) ? rows : []) { const f = parseFocus(s.focus); if (f) byDomain.set(String(s.domain || "").trim().toLowerCase().replace(/^www\./, ""), f); }
      saved = { at: Date.now(), byDomain };
    } catch (e) { console.error("site focus lookup failed", e); if (!saved) throw new FocusUnknown(); }
  }
  return saved.byDomain.get(domain) || BUILT_IN[domain] || null;
}

function previewFocus(text: string): SiteFocus | null {
  const raw: any = {};
  for (const part of text.split(";")) {
    const [k, v = ""] = part.split(":").map((x) => x.trim());
    if (k === "area") raw.areas = v.split(","); else if (k === "type") raw.types = v.split(",");
    else if (k === "acres") raw.minAcres = v; else if (k === "place") raw.place = v; else if (k === "waterfront" || k === "view") raw[k] = true;
    else if (FOCUS_WATER[k]) { raw.waterfront = true; raw.water = k; }
  }
  return parseFocus(raw);
}

export async function focusForRequest(context: any): Promise<SiteFocus | null> {
  try {
    const url: URL = context.url, path = url.pathname;
    if (SKIP_PAGE.test(path) || (path.startsWith("/api/") && !FOCUS_API.test(path)) || /\.(css|js|mjs|png|jpe?g|webp|avif|gif|svg|ico|woff2?|map)$/i.test(path)) return null;
    // saved-search emails ask bc.realestate's listing API on behalf of the site the search was saved on (lib/savedSearches/pageSearch.ts)
    const forSite = path.startsWith("/api/") ? String(url.searchParams.get("focusSite") || "").trim().toLowerCase().replace(/^www\./, "") : "";
    if (forSite) return await savedFocus(forSite);
    let host = url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") {
      let ref = ""; try { ref = new URL(context.request.headers.get("referer") || "").searchParams.get("siteDomain") || ""; } catch {}
      host = (url.searchParams.get("siteDomain") || ref).replace(/^www\./, "").toLowerCase();
    }
    if (import.meta.env.DEV) {
      const asked = url.searchParams.get("focus");
      if (asked) context.cookies.set("focus_preview", asked, { path: "/" });
      const text = asked || context.cookies.get("focus_preview")?.value || "";
      if (text && text !== "off") return previewFocus(text);
    }
    if (!host || host === "bc.realestate") return null; // the portal always covers everything
    return await savedFocus(host);
  } catch (e) {
    if (e instanceof FocusUnknown && context.url.searchParams.has("focusSite")) throw e; // an email must never go out with homes the site doesn't cover
    console.error("site focus failed", e); return null;
  }
}
