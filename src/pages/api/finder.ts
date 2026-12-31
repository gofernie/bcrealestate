// home-finder-v1: questions, neighbourhoods (or parks) and today's homes for the "Find my home" pop-up. Loaded when someone opens it.
import type { APIRoute } from "astro";
import { getSite } from "../../lib/getSite";
import { finderData, finderKind, nearbyHomes } from "../../lib/finder";
export const prerender = false;
const json = (o: any, status = 200, cache = "no-store") => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": cache } });

export const GET: APIRoute = async ({ url }) => {
  try {
    const city = String(url.searchParams.get("city") || "nanaimo").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.localhost$/, ".bc.realestate");
    const domain = host === "localhost" || host === "127.0.0.1" ? (import.meta.env.DEV && url.searchParams.get("siteDomain")) || "bc.realestate" : host;
    const site = await getSite(domain, city), kind = finderKind(site, city);
    if (!kind) return json({ ok: false, error: "No finder for this site yet" }, 404);
    if (url.searchParams.has("near")) return json({ ok: true, ...(kind === "areas" ? await nearbyHomes(city, domain) : { towns: [], homes: [] }) }, 200, "public, max-age=300"); // finder-next-town-v1
    return json({ ok: true, ...(await finderData(kind, city, site)) }, 200, "public, max-age=300");
  } catch (e: any) {
    console.error("[finder]", e?.message || e);
    return json({ ok: false, error: "Couldn't load the homes" }, 500);
  }
};
