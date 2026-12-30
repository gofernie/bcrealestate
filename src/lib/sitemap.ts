import { publishedDirectories, dirPath, entryPath } from "./directories";
import { areaTwins } from "./areaTwins";
import { createClient } from "@supabase/supabase-js";
import { storiesFor } from "./stories";
import { focusAllowsPage } from "./siteFocus";

export const BASE_URL = "https://bc.realestate";
const PRIMARY = "bc.realestate";

const slugify = (value: unknown) =>
  String(value || "").trim().toLowerCase()
    .replace(/^pq[\s-]+/i, "").replace(/&/g, "and").replace(/\//g, "-")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

type Entry = { loc: string; lastmod?: string };

const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const cleanHost = (h: unknown) => String(h || "").trim().toLowerCase().replace(/^www\./, "");

/* sitemap-host-v1: each domain's sitemap lists only its own sites' pages. On localhost, ?host= picks a domain to preview. */
export function hostFrom(url: URL): string {
  const h = cleanHost(url.hostname.replace(/\.localhost$/, ".bc.realestate"));
  if (h === "localhost" || h === "127.0.0.1") return cleanHost(url.searchParams.get("host") || PRIMARY);
  return h;
}

async function sitesFor(supabase: any, host: string) {
  const { data, error } = await supabase.from("sites").select("id, domain, city").not("city", "is", null);
  if (error) console.error("Sitemap sites query failed:", error);
  const all = (data || []) as any[];
  const mine = all.filter((s) => cleanHost(s.domain) === host);
  const primaryCities = new Set(all.filter((s) => cleanHost(s.domain) === PRIMARY).map((s) => slugify(s.city)));
  const cities = Array.from(new Set(mine.map((s) => slugify(s.city)).filter(Boolean))) as string[];
  return { mine, cities, primaryCities, siteIds: mine.map((s) => s.id) };
}

/** City, type, area and intent pages for this domain: the evergreen pages that should rank. */
export async function pageEntries(host: string = PRIMARY): Promise<Entry[]> {
  const supabase = db();
  const base = `https://${host}`;
  const { cities, siteIds, mine } = await sitesFor(supabase, host);
  const out = new Map<string, Entry>();
  const add = (loc: string, lastmod?: string) => { if (!out.has(loc)) out.set(loc, { loc, lastmod }); };
  add(`${base}/`);
  if (!siteIds.length) return Array.from(out.values());
  let pagesQuery = supabase.from("intent_pages").select("*").eq("is_published", true); // seo-sitemap-copy-v1: copy fields too, so written-up combo pages are listed
  pagesQuery = host === PRIMARY ? pagesQuery.or(`site_id.in.(${siteIds.join(",")}),site_id.is.null`) : pagesQuery.in("site_id", siteIds);
  const [pagesResult, areasResult] = await Promise.all([pagesQuery, supabase.from("area_boundaries").select("city,area_slug,area_name")]);
  if (pagesResult.error) console.error("Sitemap intent pages query failed:", pagesResult.error);
  if (areasResult.error) console.error("Sitemap areas query failed:", areasResult.error);
  const corePages = ["", "areas", "homes", "condos", "townhomes", "mobile-homes", "land"].filter(focusAllowsPage); // seo-sitemap-clean-v1: /searches 301s everywhere, so it is not listed
  // sitemap-root-v1: on agent sites the main city lives at "/", and /{city}/ just redirects there, so leave it out
  const homeCity = host !== PRIMARY ? slugify(mine[0]?.city) : "";
  for (const city of cities) for (const page of corePages) if (page || city !== homeCity) add(page ? `${base}/${city}/${page}` : `${base}/${city}/`);
  /* market-intel-sitemap-v1 */ const today = new Date().toISOString().slice(0, 10);
  for (const city of cities) add(`${base}/${city}/market-intelligence`, today);
  if (host === PRIMARY) add(`${base}/greater-victoria/market-intelligence`, today);
  const twins = await areaTwins(supabase, pagesResult.data || []); // area-twin-v1: these 301 to the neighbourhood page
  for (const page of pagesResult.data || []) {
    if (twins.has(String(page.id))) continue;
    const city = slugify(page.city), slug = slugify(page.slug);
    const __copyWords = [page.intro_copy, page.neighbourhood_copy, page.seo_long].filter(Boolean).join(" ").split(/\s+/).filter(Boolean).length; // seo-sitemap-copy-v1: same 250-word rule as the page's noindex
    if ((/(^|-)(under|over)-\d|(^|-)\d+-bedrooms?(-|$)|one-floor|newer-homes|homes-\d{1,3}-\d{3}(-\d{3})?$/i.test(slug) && __copyWords < 250) || new RegExp("^" + city + "-(homes|condos|townhomes|land|mobile-homes)$").test(slug)) continue; // seo-sitemap-clean-v1: unwritten combo pages are noindexed; {city}-homes etc. redirect to /{city}/homes
    if (city && slug && cities.includes(city)) add(`${base}/${city}/${slug}`, page.updated_at ? String(page.updated_at).slice(0, 10) : undefined);
  }
  for (const area of areasResult.data || []) {
    const city = slugify(area.city), slug = slugify(area.area_slug || area.area_name);
    if (city === "lantzville" && /^(upper|lower)-lantzville$/.test(slug)) continue; // seo-moved-pages-v1: 301s to /nanaimo/...
    if (city && slug && cities.includes(city)) add(`${base}/${city}/${slug}`);
  }
  // sitemap-more-v1: About, live guides and published buildings were missing, so Google and the cache warmer never saw them
  if (host !== PRIMARY) add(`${base}/about`);
  const [guidesResult, buildingsResult] = await Promise.all([
    supabase.from("guide_pages").select("city,slug,updated_at").in("site_id", siteIds).eq("status", "live"),
    supabase.from("buildings").select("city,slug,updated_at").in("site_id", siteIds).eq("status", "published"),
  ]);
  for (const [res, kind] of [[guidesResult, "guides"], [buildingsResult, "buildings"]] as const) {
    if (res.error) { if (!/does not exist|schema cache/i.test(res.error.message || "")) console.error(`Sitemap ${kind} query failed:`, res.error); continue; }
    for (const r of res.data || []) {
      const city = slugify(r.city), slug = slugify(r.slug);
      if (!city || !slug || !cities.includes(city)) continue;
      add(`${base}/${city}/${kind}`);
      add(`${base}/${city}/${kind}/${slug}`, r.updated_at ? String(r.updated_at).slice(0, 10) : undefined);
    }
  }
  // directory-v1: lists and their pages (parks keep their old addresses, and belong to one domain)
  for (const { dir, entries } of await publishedDirectories(supabase, siteIds)) {
    if (!cities.includes(dir.city)) continue;
    add(base + dirPath(dir));
    if (dir.kind !== "parks") for (const e of entries) add(base + entryPath(dir, e.slug), e.updated_at ? String(e.updated_at).slice(0, 10) : undefined);
  }
  if (host === "nanaimomobiles.com") { // park pages: bc.realestate shows them too, but names these as canonical
    const { data: parks } = await supabase.from("directory_entries").select("slug, updated_at, directories!inner(kind, status)").eq("directories.kind", "parks").eq("directories.status", "published").eq("status", "published");
    for (const p of (parks || []) as any[]) add(`${base}/parks/${p.slug}`, p.updated_at ? String(p.updated_at).slice(0, 10) : undefined);
  }
  for (const s of storiesFor(host)) if (cities.includes(s.city)) add(`${base}/${s.city}/guides/${s.slug}`, s.updated_at); // cedar-bowl-story-v1
  return Array.from(out.values()).sort((a, b) => a.loc.localeCompare(b.loc));
}

/** Active listings only. Other domains list listings only for cities bc.realestate doesn't cover, so each listing appears once. */
export async function listingEntries(host: string = PRIMARY): Promise<Entry[]> {
  const supabase = db();
  const base = `https://${host}`;
  const { cities: own, primaryCities } = await sitesFor(supabase, host);
  const cities = host === PRIMARY ? own : own.filter((c) => !primaryCities.has(c));
  if (!cities.length) return [];
  const batchSize = 1000;
  const { count, error } = await supabase.from("listing_rows").select("id", { count: "exact", head: true }).eq("status", "A");
  if (error) { console.error("Sitemap listing count failed:", error); return []; }
  const pages = Math.ceil(Number(count || 0) / batchSize);
  const results = await Promise.all(Array.from({ length: pages }, (_, i) =>
    supabase.from("listing_rows")
      .select("id, mls_number, normalized_city, updated_at, address, image_url")
      .eq("status", "A").order("id", { ascending: true }).range(i * batchSize, i * batchSize + batchSize - 1)));
  const out = new Map<string, Entry>();
  for (const r of results) {
    if (r.error) { console.error("Sitemap listing page failed:", r.error); continue; }
    for (const l of r.data || []) {
      const city = slugify(l.normalized_city);
      const id = String(l.mls_number || l.id || "").trim();
      const complete = city && id && String(l.address || "").trim().length >= 5 && Boolean(l.image_url);
      if (complete && cities.includes(city)) {
        const loc = `${base}/${city}/listing/${encodeURIComponent(id)}`;
        if (!out.has(loc)) out.set(loc, { loc, lastmod: l.updated_at ? String(l.updated_at).slice(0, 10) : undefined });
      }
    }
  }
  return Array.from(out.values()).sort((a, b) => a.loc.localeCompare(b.loc));
}

export function urlsetXml(entries: Entry[]) {
  const body = entries.map((e) => `  <url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function sitemapIndexXml(names: string[], base: string = BASE_URL) {
  const today = new Date().toISOString().slice(0, 10);
  const body = names.map((n) => `  <sitemap><loc>${base}/${n}</loc><lastmod>${today}</lastmod></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

export const xmlResponse = (xml: string) =>
  new Response(xml, {
    status: 200,
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });