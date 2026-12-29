// cache-purge-v1: clear a city's cached pages after an admin change, from production or from localhost.
// Localhost and production share one database, so a save on localhost changes the live site too. The dev server
// cannot purge Netlify's cache itself, so it asks production to do it (signed with a token only the two servers know).
import { purgeCache } from "@netlify/functions";
import { createHash } from "node:crypto";

const PROD_ORIGIN = "https://bc.realestate";
const tagSafe = (v: any) => String(v || "").trim().toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function purgeToken(serviceKey: string | undefined) {
  return createHash("sha256").update("cache-purge:" + String(serviceKey || "")).digest("hex");
}

export const isPurgeTag = (t: any) => typeof t === "string" && /^(city|host)-[a-z0-9-]{1,80}$/.test(t);

// Tags for a city: the bc.realestate city pages, plus the whole host of every agent site that shows this city.
export async function cityPurgeTags(supabase: any, city: string, siteId?: string | null): Promise<string[]> {
  const c = tagSafe(city);
  const tags = new Set<string>();
  if (c) tags.add("city-" + c);
  if (c === "victoria") tags.add("city-greater-victoria");
  try {
    let q = supabase.from("sites").select("domain");
    q = siteId && c ? q.or(`id.eq.${siteId},city.ilike.${c.replace(/-/g, " ")}`) : siteId ? q.eq("id", siteId) : q.ilike("city", c.replace(/-/g, " "));
    const { data } = await q;
    for (const r of data || []) { const d = String(r?.domain || "").trim().toLowerCase().replace(/^www\./, ""); if (d && d !== "bc.realestate") tags.add("host-" + tagSafe(d)); }
  } catch (e) { console.error("purge tag lookup failed", e); }
  return [...tags].filter(isPurgeTag);
}

export async function purgeCityCache(supabase: any, city: string, siteId?: string | null) {
  try {
    const tags = await cityPurgeTags(supabase, city, siteId);
    if (!tags.length) return;
    if (import.meta.env.DEV) {
      await fetch(PROD_ORIGIN + "/api/purge-cache", {
        method: "POST",
        headers: { "content-type": "application/json", "x-purge-token": purgeToken(import.meta.env.SUPABASE_SERVICE_ROLE_KEY) },
        body: JSON.stringify({ tags }),
      }).then((r) => { if (!r.ok) console.error("production cache purge refused", r.status); }).catch((e) => console.error("production cache purge failed", e));
    } else {
      await purgeCache({ tags });
    }
    // purge-warm-v1: a purge leaves every page of that site cold (Netlify won't serve the stale copy), so re-warm it right away
    const hosts = tags.filter((t) => t.startsWith("host-")).map((t) => t.slice(5));
    try {
      const { data } = await supabase.from("sites").select("domain");
      const domains = (data || []).map((r: any) => String(r?.domain || "").trim().toLowerCase().replace(/^www\./, "")).filter((d: string) => d && hosts.includes(tagSafe(d)));
      if (tags.includes("city-" + tagSafe(city))) domains.push("bc.realestate");
      await Promise.allSettled([...new Set(domains)].map((d) => fetch(`${PROD_ORIGIN}/.netlify/functions/cache-warm-background?host=${encodeURIComponent(d)}${d === "bc.realestate" ? `&prefix=${encodeURIComponent("/" + tagSafe(city))}` : ""}`, { method: "POST" })));
    } catch (e) { console.error("purge warm failed", e); }
  } catch (e) { console.error("cache purge failed", e); }
}

// public-sites-v1: drop one address's cached pages, with no re-warm (used when a site is opened or locked)
export async function purgeHost(domain: string): Promise<boolean> {
  const tags = ["host-" + tagSafe(domain)].filter(isPurgeTag);
  if (!tags.length) return false;
  try {
    if (!import.meta.env.DEV) { await purgeCache({ tags }); return true; }
    const r = await fetch(PROD_ORIGIN + "/api/purge-cache", { method: "POST", headers: { "content-type": "application/json", "x-purge-token": purgeToken(import.meta.env.SUPABASE_SERVICE_ROLE_KEY) }, body: JSON.stringify({ tags }) });
    return r.ok;
  } catch (e) { console.error("host purge failed", e); return false; }
}

/** Drop pages by tag, from production or localhost (directory-v1). */
export async function purgeTags(list: string[]): Promise<void> {
  const tags = list.filter(isPurgeTag); if (!tags.length) return;
  try {
    if (!import.meta.env.DEV) { await purgeCache({ tags }); return; }
    await fetch(PROD_ORIGIN + "/api/purge-cache", { method: "POST", headers: { "content-type": "application/json", "x-purge-token": purgeToken(import.meta.env.SUPABASE_SERVICE_ROLE_KEY) }, body: JSON.stringify({ tags }) });
  } catch (e) { console.error("tag purge failed", e); }
}
