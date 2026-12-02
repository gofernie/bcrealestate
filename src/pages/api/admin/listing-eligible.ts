import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { getSite } from "../../../lib/getSite";
import { eligibleListingKeys } from "../../../lib/eligibleListings";
export const prerender = false;

// listing-kit-v1: GET ?city=&siteDomain= -> { agent, siteId, own: [...ids/mls], office: [...] } for the signed-in agent of this site
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });

export const GET: APIRoute = async ({ url, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ agent: false });
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const city = String(url.searchParams.get("city") || "").toLowerCase();
  const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname) || url.hostname.endsWith(".localhost");
  const host = (local && url.searchParams.get("siteDomain")) || url.hostname.replace(/\.localhost$/, ".bc.realestate");
  const site: any = await getSite(host, city);
  const allowed = await allowedSiteIds(sb, me);
  if (!site || (allowed && !allowed.includes(site.id))) return json({ agent: false });
  const keys = await eligibleListingKeys(sb, site);
  return json({ agent: true, siteId: site.id, ...keys });
};
