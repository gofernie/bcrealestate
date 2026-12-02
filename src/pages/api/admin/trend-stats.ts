import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { getSite } from "../../../lib/getSite";
import { trendStats } from "../../../lib/trendStats";
export const prerender = false;

// trend-pick-v1
// GET ?probe=1&city=nanaimo        -> { agent: true, siteId } when the signed-in user may make content for this site
// GET ?ticker=NAN.MOB&from=&to=    -> server-computed stats for that window
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });

export const GET: APIRoute = async ({ url, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ agent: false, signedIn: false }, url.searchParams.has("probe") ? 200 : 401);
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);

  if (url.searchParams.has("probe")) {
    const city = String(url.searchParams.get("city") || "").toLowerCase();
    const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname) || url.hostname.endsWith(".localhost");
    const host = (local && url.searchParams.get("siteDomain")) || url.hostname.replace(/\.localhost$/, ".bc.realestate");
    const site: any = await getSite(host, city);
    const allowed = await allowedSiteIds(sb, me);
    const ok = !!site && (!allowed || allowed.includes(site.id));
    return json({ agent: ok, siteId: ok ? site.id : "", host, signedIn: true });
  }

  const r = await trendStats(sb, String(url.searchParams.get("ticker") || ""), String(url.searchParams.get("from") || ""), String(url.searchParams.get("to") || ""));
  return json(r, "error" in r ? 400 : 200);
};
