// listing-kit-v1: which active listings an agent site may market: its own (by MLS agent ID, team members included)
// plus its office's (by listing brokerage, within the site's towns). Mirrors /api/admin/social-listings.
import { getTeamMembers, agentIdFromEmail } from "./team";

const tag = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const LISTING_COLS = "id, mls_number, address, normalized_city, normalized_area, area, price, beds, baths, sqft, normalized_type, property_type, year_built, image_url, images, listed_at, description, listing_brokerage, status, raw";

export async function siteBrokerage(sb: any, site: any) {
  const agent = site.agent_id ? (await sb.from("agents").select("*").eq("id", site.agent_id).maybeSingle()).data : null;
  const name = String(agent?.brokerage || agent?.brokerage_name || site.brokerage || site.brokerage_name || "").replace(/[,.]?\s*\b(inc|ltd|limited|corp|corporation)\.?\s*$/i, "").trim();
  return { agent, name };
}

export async function siteAgentIds(sb: any, site: any, agent: any) {
  const ids = new Set<string>();
  const add = (v: unknown) => { const s = String(v ?? "").trim(); if (s) ids.add(s); };
  add(site.agent_mls_id);
  for (const m of getTeamMembers(site)) {
    if (m.mls_agent_id) add(m.mls_agent_id);
    else if (m.email) add(await agentIdFromEmail(sb, m.email).catch(() => ""));
  }
  if (!ids.size && agent?.email) add(await agentIdFromEmail(sb, agent.email).catch(() => ""));
  return ids;
}

/** Ids + MLS numbers the site may market, tagged own/office. */
export async function eligibleListingKeys(sb: any, site: any): Promise<{ own: string[]; office: string[] }> {
  const { agent, name } = await siteBrokerage(sb, site);
  const ids = await siteAgentIds(sb, site, agent);
  const own = new Set<string>(), office = new Set<string>();
  await Promise.all([...ids].map(async (id) => {
    const { data } = await sb.from("listing_rows").select("id, mls_number").eq("status", "A").contains("raw", { agents: [{ boardAgentId: id }] }).limit(60);
    for (const r of data || []) { own.add(String(r.id)); if (r.mls_number) own.add(String(r.mls_number)); }
  }));
  const key = name.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
  if (key.length >= 3) {
    const markets = Array.isArray(site.secondary_markets) ? site.secondary_markets.map((m: any) => tag(typeof m === "string" ? m : m?.city)) : [];
    const cities = new Set([tag(site.primary_city || site.city), ...markets].filter(Boolean));
    const { data } = await sb.from("listing_rows").select("id, mls_number, normalized_city").eq("status", "A").ilike("listing_brokerage", `%${key}%`).limit(400);
    for (const r of data || []) {
      if (cities.size && !cities.has(tag(r.normalized_city))) continue;
      if (own.has(String(r.id))) continue;
      office.add(String(r.id)); if (r.mls_number) office.add(String(r.mls_number));
    }
  }
  return { own: [...own], office: [...office] };
}

/** Server-side check for one listing. Returns "own" | "office" | "". */
export async function listingRelation(sb: any, site: any, listing: any): Promise<"own" | "office" | ""> {
  const { agent, name } = await siteBrokerage(sb, site);
  const ids = await siteAgentIds(sb, site, agent);
  const agents = Array.isArray(listing?.raw?.agents) ? listing.raw.agents : [];
  if (agents.some((a: any) => ids.has(String(a?.boardAgentId ?? "")))) return "own";
  const key = name.toLowerCase().replace(/\s+/g, " ").trim();
  if (key.length >= 3 && String(listing?.listing_brokerage || "").toLowerCase().includes(key)) return "office";
  return "";
}
