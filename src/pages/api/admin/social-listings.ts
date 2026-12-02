import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { getTeamMembers, agentIdFromEmail } from "../../../lib/team";
import { getListingImages } from "../../../lib/agent-listings";
export const prerender = false;

// social-listings-v1: only the site's own listings, plus its office's listings on request (the page asks for the listing agent's OK)
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const BASE = "id, mls_number, address, normalized_city, normalized_area, area, price, beds, baths, sqft, normalized_type, property_type, year_built, image_url, images, listed_at, lat, lng";
const COLS = BASE + ", listing_brokerage, agents:raw->agents";
const tag = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const words = (v: unknown) => String(v ?? "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

const shape = (r: any, office: boolean) => {
  const agents = Array.isArray(r.agents) ? r.agents : [];
  const mls = String(r.mls_number || r.id);
  return {
    id: String(r.id), mls, office,
    address: String(r.address || "").trim(),
    city: tag(r.normalized_city), cityLabel: words(r.normalized_city),
    area: words(r.normalized_area || r.area || ""),
    price: num(r.price), beds: num(r.beds), baths: num(r.baths), sqft: num(r.sqft), year: num(r.year_built),
    type: words(r.normalized_type || r.property_type || ""),
    images: getListingImages(r).map((u) => u.replace("class=medium", "class=large")).slice(0, 24),
    path: `/${tag(r.normalized_city)}/listing/${encodeURIComponent(mls)}`,
    brokerage: String(r.listing_brokerage || ""),
    listedBy: agents.map((a: any) => String(a?.name || [a?.firstName, a?.lastName].filter(Boolean).join(" ") || "").trim()).filter(Boolean).slice(0, 2),
    listedAt: r.listed_at || null,
    lat: Number(r.lat) || null, lng: Number(r.lng) || null, /* map-tile-v1 */
  };
};

export const GET: APIRoute = async ({ url, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  const siteId = String(url.searchParams.get("site_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return json({ error: "Missing site" }, 400);
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const allowed = await allowedSiteIds(sb, me);
  if (allowed && !allowed.includes(siteId)) return json({ error: "Not found" }, 404);
  const { data: site } = await sb.from("sites").select("*").eq("id", siteId).maybeSingle();
  if (!site) return json({ error: "Not found" }, 404);
  const agent = site.agent_id ? (await sb.from("agents").select("*").eq("id", site.agent_id).maybeSingle()).data : null;

  const ids = new Set<string>();
  const add = (v: unknown) => { const s = String(v ?? "").trim(); if (s) ids.add(s); };
  add(site.agent_mls_id);
  for (const m of getTeamMembers(site)) {
    if (m.mls_agent_id) add(m.mls_agent_id);
    else if (m.email) add(await agentIdFromEmail(sb, m.email).catch(() => ""));
  }
  if (!ids.size && agent?.email) add(await agentIdFromEmail(sb, agent.email).catch(() => ""));

  const pick = async (build: (cols: string) => any) => { let r = await build(COLS); if (r.error) r = await build(BASE); return r; };
  const own: any[] = [];
  const seen = new Set<string>();
  await Promise.all([...ids].map(async (id) => {
    const { data, error } = await pick((cols) => sb.from("listing_rows").select(cols).eq("status", "A").contains("raw", { agents: [{ boardAgentId: id }] }).order("listed_at", { ascending: false }).limit(30));
    if (error) console.error("social-listings own:", error.message);
    for (const r of data || []) if (!seen.has(String(r.id))) { seen.add(String(r.id)); own.push(shape(r, false)); }
  }));
  own.sort((a, b) => new Date(b.listedAt || 0).getTime() - new Date(a.listedAt || 0).getTime());

  const brokerage = String(agent?.brokerage || agent?.brokerage_name || site.brokerage || site.brokerage_name || "").replace(/[,.]?\s*\b(inc|ltd|limited|corp|corporation)\.?\s*$/i, "").trim();
  const officeName = String(url.searchParams.get("office") || "").trim() || brokerage;
  let office: any[] = [];
  let officeError = "";
  if (url.searchParams.get("include_office") === "1") {
    const key = officeName.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
    if (key.length < 3) officeError = "Type your office name as it shows on MLS.";
    else {
      const markets = Array.isArray(site.secondary_markets) ? site.secondary_markets.map((m: any) => tag(typeof m === "string" ? m : m?.city)) : [];
      const cities = new Set([tag(site.primary_city || site.city), ...markets].filter(Boolean));
      const { data, error } = await sb.from("listing_rows").select(COLS).eq("status", "A").ilike("listing_brokerage", `%${key}%`).order("listed_at", { ascending: false }).limit(300);
      if (error) officeError = "Office listings aren't available yet: " + error.message;
      office = (data || []).filter((r: any) => !seen.has(String(r.id)) && (!cities.size || cities.has(tag(r.normalized_city)))).slice(0, 80).map((r: any) => shape(r, true));
      if (!error && !office.length) officeError = `No active listings found for "${officeName}" in your towns.`;
    }
  }
  return json({ own, office, officeName, officeError, hasAgentId: ids.size > 0 });
};