import { timingStore, timingHeader, timingLog } from "./lib/serverTiming"; // server-timing-v1: first, so the fetch timer is in place before any client exists
import { focusForRequest, focusReady, runWithFocus, focusAllowsPage } from "./lib/siteFocus"; // site-focus-v1
import { defineMiddleware } from "astro:middleware";
import { createClient } from "@supabase/supabase-js";
import { purgeCache } from "@netlify/functions";
import { createSupabaseServerClient } from "./lib/supabaseServer";
import { resolveAdminAccess, checkApiAccess, forbiddenPage, isUuid, VIEW_AS_COOKIE, LAST_SITE_COOKIE } from "./lib/adminAccess";
import { PLATFORM_ADMIN_IDS } from "./lib/guideAccess";
import { readCrmDemo, crmDemoBlock, CRM_DEMO_COOKIE } from "./lib/crmDemo";
import { injectDemoFeedback } from "./lib/demoFeedback";
import { siteHandedOver, chatHost } from "./lib/demoChat";
import { PAID_SITES } from "./lib/paidSites";
import { isPublicSite } from "./lib/publicSites"; // public-sites-v1
import { redirectFor } from "./lib/siteRedirects";
import { readDemoShot } from "./lib/demoShot";
import { hoistBodyStyles } from "./lib/hoistStyles";

const tagSafe = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const SHARED_HOSTS = new Set(["bc.realestate"]);

// agent-city-guard-v1: map each domain to its primary city + secondary markets (cached 10 min)
type SiteCities = { primary: string; cities: Set<string> };
let siteCityCache: { at: number; byDomain: Map<string, SiteCities>; allCities: Set<string> } | null = null;
async function getSiteCityMap(fresh = false) {
  if (!fresh && siteCityCache && Date.now() - siteCityCache.at < 10 * 60 * 1000) return siteCityCache;
  const byDomain = new Map<string, SiteCities>();
  const allCities = new Set<string>();
  try {
    const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await sb.from("sites").select("domain, city, secondary_markets");
    for (const row of (data || []) as any[]) {
      const domain = String(row?.domain || "").replace(/^www\./, "").toLowerCase();
      const city = tagSafe(row?.city);
      if (city) allCities.add(city);
      const markets = Array.isArray(row?.secondary_markets) ? row.secondary_markets : [];
      for (const m of markets) { const mc = tagSafe(m?.city); if (mc) allCities.add(mc); }
      if (!domain) continue;
      const entry = byDomain.get(domain) || { primary: city, cities: new Set<string>() };
      if (!entry.primary && city) entry.primary = city;
      if (city) entry.cities.add(city);
      for (const m of markets) { const mc = tagSafe(m?.city); if (mc) entry.cities.add(mc); }
      byDomain.set(domain, entry);
    }
  } catch (e) {
    console.error("site city map failed", e);
  }
  siteCityCache = { at: Date.now(), byDomain, allCities };
  return siteCityCache;
}

// cache-purge-v1: when an admin saves, drop that site's cached pages so changes show immediately
async function purgeAfterAdminSave(pathname: string, referer: string) {
  if (import.meta.env.DEV) return;
  try {
    // cache-purge-v2: CRM, CMA, email and session work never changes public pages, so it never purges (it used to fall through to all-pages)
    if (/^\/(admin\/(api\/(people|person-email|cma|session-[a-z-]+)|people|person|intent-sessions|leads|watches|buyers)|api\/(buyers|buyer-detail|shortlists))(\/|$)/.test(pathname) || /\/admin\/(person|people|intent-sessions|leads|watches|buyers)(\/|\?|$)/.test(referer)) return;
    const m = `${pathname} ${referer}`.match(/\/admin\/sites\/([0-9a-f-]{36})/i) || `${pathname} ${referer}`.match(/[?&](?:site_id|siteId)=([0-9a-f-]{36})/i); /* cache-purge-v3: site_id in the URL counts too */
    const tags: string[] = []; let warmHost = "", warmPrefix = ""; /* save-warm-v1 */
    if (m) {
      const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
      const { data } = await sb.from("sites").select("domain, city").eq("id", m[1]).maybeSingle();
      const domain = String(data?.domain || "").replace(/^www\./, "").toLowerCase();
      const host = tagSafe(domain);
      if (host) {
        if (data?.city) tags.push(`host-${host}-${tagSafe(data.city)}`);
        if (!SHARED_HOSTS.has(domain) || !data?.city) tags.push(`host-${host}`); warmHost = domain; /* warm-agents-v1: agent subdomains re-warm after saves too */ warmPrefix = SHARED_HOSTS.has(domain) && data?.city ? "/" + String(data.city) : "";
      }
    }
    if (!tags.length) tags.push("all-pages");
    await purgeCache({ tags });
    console.log("cache purged", tags);
    // save-warm-v1: re-warm just the purged site/city so the next visitor gets a cached page
    if (warmHost) {
      try {
        const qs = `host=${encodeURIComponent(warmHost)}${warmPrefix ? `&prefix=${encodeURIComponent(warmPrefix)}` : ""}`;
        const wr = await fetch(`https://bc.realestate/.netlify/functions/cache-warm-background?${qs}`, { method: "POST" });
        console.log("save warm started", warmHost, warmPrefix, wr.status);
      } catch (e) { console.error("save warm failed", e); }
    }
  } catch (e) {
    console.error("cache purge failed", e);
  }
}


// root-city-v1: single-city domains serve their main city at the root (fernie.homes/buildings/x, not /fernie/buildings/x).
// Old /fernie/... URLs 301 to the root version; root URLs are rewritten internally to /fernie/...; outgoing HTML/XML links are rewritten.
// Other towns on the same domain (e.g. /sparwood/, /elkford/) keep their folder.
const ROOT_CITY_HOSTS: Record<string, { city: string; others: string[] }> = {
  "fernie.homes": { city: "fernie", others: ["sparwood", "elkford"] },
};
const ROOT_LEVEL = new Set(["404","motels-hotels-for-sale","about","admin","api","crm-demo","explore","for","forgot-password","greater-victoria","index","listings","locus-privacy","locus-data-deletion","login","logout","minesweeper","mobile-home-parks-in-nanaimo","my-searches","parks","portal","posts","press","price-check","privacy","real-estate-match","report","reset-password","shortlists","streetindex","team","terms","account","unsubscribe","buyers","_astro","_image","fonts","images","img","js","css","bg-presets","brand","chat-icons","email","ski-icons","__demo-access"]);
const escRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function stripRootCity(body: string, city: string, host: string, cities: string[]) {
  const c = escRe(city), h = escRe(host);
  body = body.replace(new RegExp(`(https?://(?:www\\.)?${h})/${c}(?:/|(?=[?#"'\\s<]))`, "g"), "$1/");
  body = body.replace(new RegExp(`(["'\`=])/${c}(?:/|(?=[?#"'\`\\s]))`, "g"), "$1/");
  const meta = `<meta name="locus-root-city" content="${city}" data-cities="${cities.join(",")}">`;
  return /<head[^>]*>/i.test(body) ? body.replace(/<head[^>]*>/i, (m) => m + meta) : body;
}

// mobiles-areas-v1: Nanaimo's area pages, so nanaimomobiles.com can show them (its focus leaves only the mobile homes)
let mobilesAreas: { at: number; set: Set<string> } | null = null;
async function isNanaimoArea(slug: string) {
  if (!mobilesAreas || Date.now() - mobilesAreas.at > 600_000) {
    try {
      const { createClient } = await import("@supabase/supabase-js");
      const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
      const { data, error } = await sb.from("area_boundaries").select("area_slug").eq("city", "nanaimo");
      if (error) throw error;
      mobilesAreas = { at: Date.now(), set: new Set((data || []).map((r: any) => String(r.area_slug || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"))) };
    } catch (e) { console.error("mobiles areas failed", e); if (!mobilesAreas) return false; }
  }
  return mobilesAreas.set.has(slug);
}

const mainHandler = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;
  // local-site-carry-v1: dev server only. A clicked link loses ?siteDomain=; carry it over from the page it was clicked on, so the preview stays on that site
  if (import.meta.env.DEV && /^(localhost|127\.0\.0\.1)$/.test(context.url.hostname) && context.request.method === "GET" && context.request.headers.get("sec-fetch-dest") === "document" && !context.url.searchParams.has("siteDomain") && !/^\/(api|admin|_[^/]*|login|logout)(\/|$)/.test(pathname) && !/\.[a-z0-9]{2,5}$/i.test(pathname)) {
    try {
      const ref = new URL(context.request.headers.get("referer") || "");
      const from = ref.origin === context.url.origin && !ref.pathname.startsWith("/admin") ? ref.searchParams.get("siteDomain") : "";
      if (from) {
        const u = new URL(context.url); u.searchParams.set("siteDomain", from);
        return new Response(null, { status: 302, headers: { Location: u.pathname + u.search, "Cache-Control": "no-store" } });
      }
    } catch {}
  }
  // slug-normalize-v1: /campbell%20river/... or /Campbell-River/... 301 to /campbell-river/...
  {
    const segs = pathname.split("/");
    const first = segs[1] || "";
    if (first && !first.startsWith("_") && /%20|\+|[A-Z]/.test(first) && !/\.[a-z0-9]{2,5}$/i.test(pathname)) {
      let clean = first;
      try { clean = decodeURIComponent(first.replace(/\+/g, " ")); } catch {}
      segs[1] = clean.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (segs[1] && segs[1] !== first) return new Response(null, { status: 301, headers: { Location: segs.join("/") + search } });
    }
  }
  // streetindex-host-v1: streetindex.io serves /streetindex pages (same MarketTicker as bc.realestate)
  {
    const reqHost = context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    const isLocalReq = reqHost === "localhost" || reqHost === "127.0.0.1";
    const onSI = reqHost === "streetindex.io" || (isLocalReq && context.url.searchParams.get("siteDomain") === "streetindex.io");
    const p = pathname.replace(/\/+$/, "") || "/";
    if (!onSI && (p === "/streetindex" || p.startsWith("/streetindex/"))) return new Response("Not found", { status: 404 });
    if (onSI && !p.startsWith("/streetindex") && !/^\/(api|_astro|_image|js|css|images|img|fonts)(\/|$)/.test(p) && !/\.[a-z0-9]{2,5}$/i.test(p)) {
      const parts = p.split("/").filter(Boolean);
      if (parts.length > 1) return new Response(null, { status: 301, headers: { Location: `/${parts[0]}/${isLocalReq ? "?siteDomain=streetindex.io" : ""}` } });
      const res = await next((parts.length ? `/streetindex/${parts[0]}` : "/streetindex") + search);
      res.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      res.headers.set("Netlify-CDN-Cache-Control", "public, durable, s-maxage=43200, stale-while-revalidate=604800");
      res.headers.set("Netlify-Vary", "query=siteDomain");
      res.headers.set("Netlify-Cache-Tag", "all-pages,host-streetindex-io" + (parts[0] ? ",city-" + parts[0] : ""));
      return res;
    }
  }
  // nanaimomobiles-guard-v1: nanaimomobiles.com only serves its own pages; everything else 301s to the same path on bc.realestate
  {
    const reqHost = context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    const isLocalReq = reqHost === "localhost" || reqHost === "127.0.0.1";
    const onNanaimoMobiles =
      reqHost === "nanaimomobiles.com" ||
      (isLocalReq && context.url.searchParams.get("siteDomain") === "nanaimomobiles.com");
    if (onNanaimoMobiles) {
      const p = pathname.replace(/\/+$/, "") || "/";
      const isMobileHome = p === "/nanaimo" && context.url.searchParams.get("type") === "mobile"; // "/" rewrites here
      const keep =
        p === "/" ||
        isMobileHome ||
        p === "/nanaimo/mobile-homes" || p.startsWith("/nanaimo/mobile-homes/") ||
        p === "/nanaimo/areas" || /^\/nanaimo\/[a-z0-9-]*mobile-homes[a-z0-9-]*$/.test(p) /* nm-area-pages-v1 */ ||
        p === "/nanaimo/park-directory" || p.startsWith("/nanaimo/park-directory/") ||
        p === "/nanaimo/market-intelligence" || p === "/nanaimo/mobile-market" /* mobile-market-v1 */ ||
        (/^\/nanaimo\/[a-z0-9-]+$/.test(p) && (await isNanaimoArea(p.slice(9)))) /* mobiles-areas-v1 */ ||
        p === "/nanaimo/collections" || p === "/nanaimo/guides" || p.startsWith("/nanaimo/guides/") /* its own mobile home guides */ ||
        p.startsWith("/nanaimo/directory/") /* directory-v1 */ || p.startsWith("/parks/") /* mobiles-parks-v1 */ ||
        p === "/mobile-home-parks-in-nanaimo" || p.startsWith("/mobile-home-parks-in-nanaimo/") ||
        /^\/(api|admin|_astro|_image|js|css|images|img|fonts|login|logout|shortlists|listings|account|unsubscribe|reset-password)(\/|$)/.test(p) ||
        /\.[a-z0-9]{2,5}$/i.test(p);
      if (!keep) {
        if (p === "/nanaimo") return new Response(null, { status: 302, headers: { Location: "/" + search, "Cache-Control": "no-store" } }); // keep ?listing_id= so links to a home still open it
        const q = new URLSearchParams(search);
        q.delete("siteDomain");
        if (isLocalReq) { q.set("siteDomain", "bc.realestate"); return new Response(null, { status: 302, headers: { Location: `${pathname}?${q}`, "Cache-Control": "no-store" } }); } // local preview: stay on this computer
        const qs = q.toString();
        return new Response(null, {
          status: 301,
          headers: { Location: `https://bc.realestate${pathname}${qs ? `?${qs}` : ""}`, "Cache-Control": "public, max-age=3600" },
        });
      }
    }
  }

  // junk-url-guard-v1: old link bug left endless "-real-estate-market" URLs; collapse or 404 them
  const JUNK_BASES = new Set(["404", "contact", "explore", "search", "searches", "login", "about", "privacy", "terms", "admin", "api"]);
  const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (pathname === "/404" || pathname === "/404/") return notFound();
  const segs = pathname.split("/").filter(Boolean);
  if (segs.length && /(?:-real-estate-market)+$/i.test(segs[0])) {
    const base = segs[0].replace(/(?:-real-estate-market)+$/i, "").toLowerCase();
    if (!base || JUNK_BASES.has(base)) return notFound();
    const rest = segs.slice(1).join("/");
    return context.redirect(rest ? `/${base}/${rest}` : `/${base}/`, 301);
  }
  // seo-moved-pages-v1: duplicate pages merged into one URL
  const MOVED: Record<string, string> = { "/lantzville/upper-lantzville": "/nanaimo/upper-lantzville", "/lantzville/lower-lantzville": "/nanaimo/lower-lantzville" };
  const __moved = MOVED[pathname.replace(/\/+$/, "").toLowerCase()];
  if (__moved) return context.redirect(__moved + context.url.search, 301);
  if (pathname.replace(/\/+$/, "") === "/explore") {
    const c = context.url.searchParams.get("city") || "";
    if (/-real-estate-market/i.test(c)) {
      const base = c.replace(/(?:-real-estate-market)+$/i, "").toLowerCase();
      const q = new URLSearchParams(context.url.searchParams);
      if (!base || JUNK_BASES.has(base)) q.delete("city"); else q.set("city", base);
      const qs = q.toString();
      return context.redirect(`/explore${qs ? `?${qs}` : ""}`, 301);
    }
  }

  // agent-city-guard-v1: agent sites only serve their own markets; other city paths go to the primary city
  {
    const reqHost = context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    const isLocalReq = reqHost === "localhost" || reqHost === "127.0.0.1";
    const siteHost = isLocalReq
      ? (context.url.searchParams.get("siteDomain") || "").replace(/^www\./, "").toLowerCase()
      : reqHost;
    if (siteHost && !SHARED_HOSTS.has(siteHost) && siteHost !== "nanaimomobiles.com" && segs[0]) {
      let map = await getSiteCityMap();
      let site = map.byDomain.get(siteHost);
      const seg = tagSafe(segs[0]);
      // agent-city-guard-v1b: a market added in the last 10 min isn't in the cache yet; reload once before redirecting away
      if (site && site.primary && map.allCities.has(seg) && !site.cities.has(seg) && Date.now() - map.at > 5000) { map = await getSiteCityMap(true); site = map.byDomain.get(siteHost); }
      /* agent-root-home-v1: the main city lives at "/" on agent sites; /{primary}/ 301s home (index.astro rewrites "/" back with root_rewrite=1) */
      if (site && site.primary && segs.length === 1 && seg === site.primary && context.request.method === "GET" && context.url.searchParams.get("root_rewrite") !== "1") {
        const qs = context.url.searchParams.toString();
        return new Response(null, { status: 301, headers: { Location: "/" + (qs ? "?" + qs : ""), "Cache-Control": "no-store" } });
      }
      if (site && site.primary && map.allCities.has(seg) && !site.cities.has(seg)) {
        const q = isLocalReq ? `?siteDomain=${encodeURIComponent(siteHost)}` : "";
        return new Response(null, {
          status: 302,
          headers: { Location: isLocalReq ? `/${site.primary}/${q}` : "/", "Cache-Control": "no-store" },
        });
      }
    }
  }

  // site-focus-v1: home-type pages a specialist site doesn't cover go to its home page
  if (segs.length === 2 && context.request.method === "GET" && !focusAllowsPage(segs[1].toLowerCase())) {
    const sd = context.url.searchParams.get("siteDomain");
    return new Response(null, { status: 302, headers: { Location: "/" + (sd ? "?siteDomain=" + encodeURIComponent(sd) : ""), "Cache-Control": "no-store" } });
  }

  // root-city-v1: main city at the root on single-city domains
  let __rootCityRewrite = ""; let __rootCity: { city: string; host: string; cities: string[] } | null = null;
  {
    const reqHost = context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    const isLocalReq = reqHost === "localhost" || reqHost === "127.0.0.1";
    const siteHost = isLocalReq ? (context.url.searchParams.get("siteDomain") || "").replace(/^www\./, "").toLowerCase() : reqHost;
    // root-city-local-v1: on localhost, a clicked root link loses ?siteDomain=; carry it over from the page it was clicked on
    if (isLocalReq && !siteHost && (context.request.method === "GET" || context.request.method === "HEAD")) {
      let refDomain = "";
      try { refDomain = (new URL(context.request.headers.get("referer") || "").searchParams.get("siteDomain") || "").replace(/^www\./, "").toLowerCase(); } catch {}
      const first = (segs[0] || "").toLowerCase();
      if (refDomain && ROOT_CITY_HOSTS[refDomain] && !/\.[a-z0-9]{2,5}$/i.test(pathname) && !first.startsWith("_") && !ROOT_LEVEL.has(first)) {
        const u = new URL(context.url); u.searchParams.set("siteDomain", refDomain);
        return new Response(null, { status: 302, headers: { Location: u.pathname + u.search + u.hash, "Cache-Control": "no-store" } });
      }
    }
    const cfg = ROOT_CITY_HOSTS[siteHost];
    if (cfg) {
      const map = await getSiteCityMap();
      const cities = [cfg.city, ...cfg.others];
      __rootCity = { city: cfg.city, host: siteHost, cities };
      const first = (segs[0] || "").toLowerCase();
      const isFile = /\.[a-z0-9]{2,5}$/i.test(pathname);
      const isGet = context.request.method === "GET" || context.request.method === "HEAD";
      if (first === cfg.city && isGet && context.url.searchParams.get("root_rewrite") !== "1" && !ROOT_LEVEL.has((segs[1] || "").toLowerCase())) {
        const rest = segs.slice(1).join("/");
        const qs = context.url.searchParams.toString();
        return new Response(null, { status: 301, headers: { Location: "/" + rest + (rest && pathname.endsWith("/") ? "/" : "") + (qs ? "?" + qs : ""), "Cache-Control": "public, max-age=3600" } });
      }
      if (first && !isFile && !first.startsWith("_") && !first.startsWith(".") && !ROOT_LEVEL.has(first) && !cities.includes(first) && !map.allCities.has(tagSafe(first))) {
        __rootCityRewrite = `/${cfg.city}${pathname}${search}`;
      }
    }
  }

  // agent-city-guard-v2: /explore?city=X on agent sites stays inside the agent's markets
  {
    const reqHost = context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
    const isLocalReq = reqHost === "localhost" || reqHost === "127.0.0.1";
    const siteHost = isLocalReq
      ? (context.url.searchParams.get("siteDomain") || "").replace(/^www\./, "").toLowerCase()
      : reqHost;
    const c = tagSafe(context.url.searchParams.get("city") || "");
    if (siteHost && !SHARED_HOSTS.has(siteHost) && siteHost !== "nanaimomobiles.com" && c && pathname.replace(/\/+$/, "") === "/explore") {
      const map = await getSiteCityMap();
      const site = map.byDomain.get(siteHost);
      if (site && site.primary && !site.cities.has(c)) {
        const q = new URLSearchParams(context.url.searchParams);
        q.set("city", site.primary);
        return new Response(null, {
          status: 302,
          headers: { Location: `/explore?${q.toString()}`, "Cache-Control": "no-store" },
        });
      }
    }
  }

  const isGuardedWrite = context.request.method !== "GET" && context.request.method !== "HEAD" && /^\/api\/(site-settings|shortlists\/(create|delete|add-item)|create-agent|prospect-pages\/)/.test(pathname);
  const isAdminRoute = isGuardedWrite || pathname === "/admin" || pathname.startsWith("/admin/") || /^\/(shortlists|listings)\/?$/.test(pathname) || pathname.startsWith("/api/admin/") || pathname === "/api/buyers" || pathname.startsWith("/api/buyers/") || pathname === "/api/buyer-detail";
  const isWrite = context.request.method !== "GET" && context.request.method !== "HEAD";
  const referer = context.request.headers.get("referer") || "";

  if (!isAdminRoute) {
    let response = await (__rootCityRewrite ? next(__rootCityRewrite) : next());
    // root-city-v1: rewrite /{city}/ links in the page to root links
    if (__rootCity && context.request.method === "GET" && response.status === 200 && /text\/html|xml/.test(response.headers.get("content-type") || "")) {
      try { const h = new Headers(response.headers); h.delete("content-length"); response = new Response(stripRootCity(await response.text(), __rootCity.city, __rootCity.host, __rootCity.cities), { status: response.status, statusText: response.statusText, headers: h }); } catch {}
    }
    // admin screens that save through /api/... endpoints
    if (isWrite && pathname.startsWith("/api/") && /\/admin\//.test(referer) && response.status < 400) {
      try {
        const sb = createSupabaseServerClient(context.cookies);
        const { data: { user } } = await sb.auth.getUser();
        if (user) await purgeAfterAdminSave(pathname, referer);
      } catch {}
    }
    // cdn-cache-api-v1: read-only public data APIs are the same for every visitor, so cache them at the CDN too
    try {
      const cacheableApi = /^\/api\/(home-listings|finder|listing-detail|listing-filters|listing-style|osm-amenities|photo-kind|greater-victoria-listings|market-ticker-data)\/?$/.test(pathname);
      const apiType = response.headers.get("content-type") || "";
      if (context.request.method === "GET" && cacheableApi && response.status === 200 && apiType.includes("json") && !response.headers.has("set-cookie")) { /* cdn-cache-api-v2: apply even when the API sets its own short Cache-Control */
        if (!response.headers.has("cache-control")) response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
        response.headers.set("Netlify-CDN-Cache-Control", pathname.startsWith("/api/listing-detail") ? "public, durable, s-maxage=3600, stale-while-revalidate=86400" : "public, durable, s-maxage=43200, stale-while-revalidate=604800");
        // cdn-cache-api-v3: Netlify ignores the query string in cache keys unless told otherwise, so ?id=A and ?id=B were sharing one cached answer
        if (!response.headers.has("netlify-vary")) response.headers.set("Netlify-Vary", "query");
        const apiHostTag = "host-" + tagSafe(context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, ""));
        const apiCity = tagSafe(context.url.searchParams.get("city") || context.url.searchParams.get("market") || ""); response.headers.set("Netlify-Cache-Tag", ["all-pages", apiHostTag, "api", apiCity ? "city-" + apiCity : ""].filter(Boolean).join(","));
      }
    } catch {}
    // cdn-cache-v1: public HTML is the same for every visitor, so let Netlify's CDN serve it
    try {
      const perVisitor = /^\/(api|login|logout|shortlists|listings|reset-password|buyers|account|unsubscribe|press|portal)(\/|$)/.test(pathname); /* client-portal-v1: never cache the buyer portal */
      const type = response.headers.get("content-type") || "";
      if (context.request.method === "GET" && !perVisitor && response.status === 200 && type.includes("text/html") && !response.headers.has("set-cookie")) { /* cdn-cache-v2: tag pages that set their own cache headers too, so admin purges reach them */
        /* browser-cache-v1: browsers reuse a public page for 1 min, then show it instantly for up to 5 more while fetching a fresh copy in the background (admin pages excluded) */
        { const cc = response.headers.get("cache-control") || ""; const isAdmin = /^\/admin(\/|$)/.test(pathname); /* browser-cache-v2: pages that set the old "max-age=0" themselves (home, areas) get the browser reuse too */
          if (!cc || (!isAdmin && /^public,\s*max-age=0,\s*must-revalidate$/i.test(cc.trim()))) response.headers.set("Cache-Control", isAdmin ? "public, max-age=0, must-revalidate" : "public, max-age=60, stale-while-revalidate=300"); }
        if (!response.headers.has("netlify-cdn-cache-control")) response.headers.set("Netlify-CDN-Cache-Control", "public, durable, s-maxage=43200, stale-while-revalidate=604800");
        const hostTag = "host-" + tagSafe(context.url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, ""));
        const seg = segs[0] ? `${hostTag}-${tagSafe(segs[0])}` : "";
        /* cache-key-v1: only query params the server reads change the cached page (gone/action/utm/junk ignored; listing_id ignored on city roots, handled in the browser) */ if (!response.headers.has("netlify-vary")) { const VARY_KEYS = ["age55","agent","agent_id","area","area_slug","areaBufferKm","areas","baths","beds","bedsMode","city","countOnly","days","district","domain","error","exclude","expanded","facets","fourSameFloor","fresh","from","gv_rewrite","gv_slug","id","kind","lat","limit","listing_id","listing_mls","lng","lsid","markers","market","maxDistKm","maxPrice","metric","minLotSqft","minPrice","minSqft","minYear","mls","msg","name","new","oceanViews","offset","otherPark","page","pageCity","petsAllowed","planMode","price","primaryOnMain","published","q","radius","return","returnTo","root_rewrite","s","sent","session","session_id","shortlist","shortlistSlug","show","site","site_id","siteDomain","siteId","slug","sort","status","style","threeSameFloor","token","type","url","viewType","waterfeature","waterfront","waterfrontType","weeks"]; const isCityRoot = pathname === "/" || /^\/[^/]+\/?$/.test(pathname); const varyKeys = isCityRoot ? VARY_KEYS.filter((k) => k !== "listing_id" && k !== "mls" && k !== "listing_mls") : VARY_KEYS; response.headers.set("Netlify-Vary", "query=" + varyKeys.join("|")); } response.headers.set("Netlify-Cache-Tag", ["all-pages", hostTag, seg, segs[0] ? "city-" + tagSafe(segs[0]) : ""].filter(Boolean).join(","));
      }
    } catch {}
    return response;
  }

  const supabase = createSupabaseServerClient(context.cookies);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const returnTo = `${pathname}${search}`;

    return context.redirect(
      `/login?returnTo=${encodeURIComponent(returnTo)}`
    );
  }

  // admin-access-v1: agents only reach their own site(s); platform screens are admin-only
  if (pathname === "/admin/view-as" || pathname === "/admin/view-as/") {
    const target = context.url.searchParams.get("site_id") || "";
    const secure = !import.meta.env.DEV;
    if (PLATFORM_ADMIN_IDS.has(user.id) && isUuid(target)) {
      context.cookies.set(VIEW_AS_COOKIE, target, { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: 60 * 60 * 8 });
      return context.redirect(`/admin/sites/${target}/pages`);
    }
    const back = context.cookies.get(VIEW_AS_COOKIE)?.value || "";
    context.cookies.delete(VIEW_AS_COOKIE, { path: "/" });
    return context.redirect(isUuid(back) ? `/admin/sites/${back}/pages` : "/admin/sites");
  }
  const gate = await resolveAdminAccess(user, context.url, context.cookies);
  if (gate.forbidden) return forbiddenPage(gate.forbidden);
  if (gate.redirect && gate.redirect !== `${pathname}${search}`) return context.redirect(gate.redirect);
  (context.locals as any).adminAccess = gate.access;
  // crm-demo-v1: a CRM demo session (signed in through /crm-demo) only reaches its own contact
  {
    const demo = readCrmDemo(context.cookies.get(CRM_DEMO_COOKIE)?.value);
    if (demo && demo.u === user.id) {
      (context.locals as any).crmDemo = demo;
      const blk = await crmDemoBlock(demo, pathname, context.url, context.request);
      if (blk?.redirect) return context.redirect(blk.redirect);
      if (blk?.deny) return new Response(JSON.stringify({ ok: false, error: blk.deny }), { status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
  }
  // agent-last-active-v1: note when an agent uses their admin (at most every 15 min; never for Chris, "view as" or the CRM demo)
  if (!PLATFORM_ADMIN_IDS.has(user.id) && !(context.locals as any).crmDemo) {
    const seen = Date.parse(String((user.app_metadata as any)?.last_active || "")) || 0;
    if (Date.now() - seen > 15 * 60_000) {
      try {
        const sbA = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
        await sbA.auth.admin.updateUserById(user.id, { app_metadata: { ...(user.app_metadata || {}), last_active: new Date().toISOString() } });
      } catch (e) { console.error("last active failed", e); }
    }
  }
  // admin-api-guard-v1
  if (pathname.startsWith("/api/") || pathname.startsWith("/admin/api/")) {
    const check = await checkApiAccess(context.request.clone(), context.url, gate.access);
    if (!check.allowed) return new Response(JSON.stringify({ ok: false, error: check.reason || "Not allowed" }), { status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  if (gate.access.isPlatformAdmin && gate.access.currentSiteId && context.cookies.get(LAST_SITE_COOKIE)?.value !== gate.access.currentSiteId) {
    context.cookies.set(LAST_SITE_COOKIE, gate.access.currentSiteId, { path: "/", httpOnly: true, sameSite: "lax", secure: !import.meta.env.DEV, maxAge: 60 * 60 * 24 * 90 });
  }

  const response = await next();
  if (isWrite && response.status < 400) await purgeAfterAdminSave(pathname, referer);
  return response;
});

// demo-gate-v1: agent demo subdomains (name.bc.realestate) need an access code and are never indexed
const DEMO_COOKIE = "demo_access"; /* paid-sites-v1: paid agents get chat instead of Feedback + Make it mine */ const showBuy = (hostname: string) => { const d = demoHostOf(hostname); return !!d && !PAID_SITES.has(d); };
function demoHostOf(hostname: string) {
  const h = hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
  return /^[a-z0-9-]+\.bc\.realestate$/.test(h) ? h : "";
}
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function demoGatePage(back: string, bad: boolean) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Private demo</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#f5f1e8;color:#2b2b2b}form{background:#fff;padding:32px;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,.08);width:min(340px,90vw)}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#666;margin:0 0 16px}input{width:100%;box-sizing:border-box;padding:10px;font-size:16px;border:1px solid #ccc;border-radius:8px;margin-bottom:12px}button{width:100%;padding:10px;font-size:16px;border:0;border-radius:8px;background:#1f4d3a;color:#fff;cursor:pointer}.err{color:#b00020}</style></head>
<body><form method="post" action="/__demo-access"><h1>Private demo</h1><p>This site is a private preview. Enter the access code to continue.</p>${bad ? '<p class="err">That code didn\'t work. Try again.</p>' : ""}<input type="hidden" name="back" value="${escHtml(back)}"><input name="code" type="password" placeholder="Access code" autofocus required><button type="submit">Continue</button></form></body></html>`;
  return new Response(html, { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

// resilience-v1: if a public page can't be built (database unreachable, crash), show a calm retry page instead of an error.
// Never cached; admin pages and APIs are left alone so real errors stay visible there.
function busyPage() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="20"><title>Back in a moment</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#f5f1e8;color:#2b2b2b;text-align:center;padding:20px}div{max-width:420px}h1{font-size:22px;margin:0 0 8px}p{color:#5d6868;line-height:1.5;margin:0 0 16px}a{display:inline-block;background:#2f6f73;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px}</style></head>
<body><div><h1>Back in a moment</h1><p>We're having trouble loading listings right now. This page will try again on its own in a few seconds.</p><a href="">Try again</a></div></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "20", "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
const isPublicPage = (ctx: any) => {
  const p = ctx.url.pathname;
  return ctx.request.method === "GET" && !/^\/(admin|api|login|logout|_astro|_image|crm-demo)(\/|$)/.test(p) && !/\.[a-z0-9]{2,5}$/i.test(p);
};

// site-chat-v1: the chat / "Ask a question" button on every public HTML page (not admin, APIs, reports or the CRM demo)
async function withSiteChat(context: any, res: Response, mode: "demo" | "public", live = false) {
  try {
    if (!res || res.status !== 200 || !isPublicPage(context) || /^\/report\//.test(context.url.pathname) || /\/ski-conditions\//.test(context.url.pathname)) return res; // ski-nochat-v1 + ski-chat-card-v1: the main ski page gets the chat (opened from its own card, bubble hidden); subpages still do not
    if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
    const h = new Headers(res.headers); h.delete("content-length");
    return new Response(injectDemoFeedback(await res.text(), mode, !live && showBuy(context.url.hostname)), { status: res.status, statusText: res.statusText, headers: h });
  } catch { return res; }
}

const handleRequest = defineMiddleware(async (context, next) => {
  /* site-redirects-v1: the site's own old addresses (Settings → Redirects) go to their new page, before anything else */
  if (context.request.method === "GET" && !/^\/(admin|api|_astro|_image|js|css|img|images|fonts)(\/|$)/.test(context.url.pathname)) {
    const local = /(^|\.)localhost$|^127\.0\.0\.1$/.test(context.url.hostname);
    const rHost = local ? (context.url.searchParams.get("siteDomain") || "") : context.url.hostname;
    const to = rHost ? await redirectFor(rHost, context.url.pathname).catch(() => null) : null;
    if (to) return new Response(null, { status: 301, headers: { Location: local && to.startsWith("/") ? to + (to.includes("?") ? "&" : "?") + "siteDomain=" + encodeURIComponent(rHost) : to, "Cache-Control": "public, max-age=3600" } });
  }
  // public-sites-v1: a site made public at /admin/live-sites has no code page, no demo buttons and is open to Google
  const demoAddress = demoHostOf(context.url.hostname);
  const live = demoAddress ? await isPublicSite(demoAddress) : false;
  if (live === null && isPublicPage(context) && !context.cookies.get(DEMO_COOKIE)?.value) return busyPage();
  const demoHost = live ? "" : demoAddress;
  const code = String(import.meta.env.DEMO_ACCESS_CODE || "");
  if (!demoHost || !code) return withSiteChat(context, await mainHandler(context, next), demoHost && !(await siteHandedOver(chatHost(context.url)).catch(() => false)) ? "demo" : "public", !!live); // site-chat-v1 (chat-handover-v1)
  const { pathname, search } = context.url;
  if (pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain", "X-Robots-Tag": "noindex" } });
  if (pathname === "/__demo-access" && context.request.method === "POST") {
    const form = await context.request.formData().catch(() => null);
    const entered = String(form?.get("code") || "").trim();
    const back = String(form?.get("back") || "/");
    const safeBack = back.startsWith("/") && !back.startsWith("//") ? back : "/";
    if (entered && entered === code) {
      const secure = import.meta.env.DEV ? "" : "; Secure";
      return new Response(null, { status: 303, headers: { Location: safeBack, "Cache-Control": "no-store", "Set-Cookie": `${DEMO_COOKIE}=${encodeURIComponent(code)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}` } });
    }
    return demoGatePage(safeBack, true);
  }
  if (pathname === "/crm-demo" || pathname === "/crm-demo/") return mainHandler(context, next); // crm-demo-v1: the signed link stands in for the site password
  if (/^\/report\/[0-9a-f-]{36}\/?$/i.test(pathname) || /^\/api\/report-(listing|photoread)\/?$/.test(pathname)) { const r = await mainHandler(context, next); try { r.headers.set("X-Robots-Tag", "noindex, nofollow"); } catch {} return r; } // cma-share-v1: shared CMA reports open without the demo password (unguessable link, noindex)
  const isAsset = /^\/(_astro|_image|fonts|images|img|js|css)(\/|$)/.test(pathname) || /\.(css|js|mjs|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|map)$/i.test(pathname);
  const shotOk = readDemoShot(context.url.searchParams.get("__shot"), context.url.hostname); // demo-shot-v1
  const hasAccess = shotOk || context.cookies.get(DEMO_COOKIE)?.value === code;
  if (!hasAccess && !isAsset) return demoGatePage(pathname + search, false);
  let res = await mainHandler(context, next);
  if (res.status >= 500 && isPublicPage(context) && (res.headers.get("content-type") || "").includes("text/html")) return busyPage();
  // demo-feedback-v1: Feedback button on every HTML page of a demo site
  if (!shotOk && res.status === 200 && context.request.method === "GET" && (res.headers.get("content-type") || "").includes("text/html")) {
    try { const h = new Headers(res.headers); h.delete("content-length"); res = new Response(injectDemoFeedback(await res.text(), (await siteHandedOver(chatHost(context.url)).catch(() => false)) ? "public" : "demo", showBuy(context.url.hostname)), { status: res.status, statusText: res.statusText, headers: h }); } catch {}
  }
  try {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    const v = res.headers.get("netlify-vary");
    res.headers.set("Netlify-Vary", v ? `${v},cookie=${DEMO_COOKIE}` : `cookie=${DEMO_COOKIE}`);
  } catch {}
  return res;
});

export const onRequest = defineMiddleware((context, next) => timingStore.getStore() ? onRequestTimed(context, next) : timingStore.run({ t0: performance.now(), items: [] }, () => onRequestTimed(context, next))); // server-timing-v1 (v2: a rewrite re-enters middleware; keep one timer for the whole request)

// site-focus-v1: a specialist site's focus applies to everything built during the request (a rewrite re-enters middleware and keeps it)
const onRequestTimed = async (context: any, next: any) => {
  if (focusReady()) return onRequestFocused(context, next);
  let focus: any = null;
  try { focus = await focusForRequest(context); } catch { return new Response(JSON.stringify({ error: "Site focus unavailable" }), { status: 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }); }
  return focus ? runWithFocus(focus, () => onRequestFocused(context, next)) : onRequestFocused(context, next);
};

const onRequestFocused = async (context: any, next: any) => {
  try {
    let res: any = await handleRequest(context, next);
    if (res && res.status >= 500 && isPublicPage(context) && (res.headers?.get("content-type") || "").includes("text/html")) return busyPage();
    // style-hoist-v1: public HTML pages get their body <style> blocks moved into <head> (no flash of old styles)
    if (res && res.status === 200 && context.request.method === "GET" && !context.url.pathname.startsWith("/admin") && (res.headers?.get("content-type") || "").includes("text/html")) {
      try { const h = new Headers(res.headers); h.delete("content-length"); const body = hoistBodyStyles(await res.text()); const rec = timingStore.getStore(); if (rec && !h.has("Server-Timing")) { h.set("Server-Timing", timingHeader(rec, context.url.searchParams.has("timing"))); timingLog(context.url.pathname, rec); } res = new Response(body, { status: res.status, statusText: res.statusText, headers: h }); } catch {}
    }
    return res;
  } catch (e) {
    console.error("page failed", context.url.pathname, e);
    if (isPublicPage(context)) return busyPage();
    throw e;
  }
};
