import { createClient } from "@supabase/supabase-js";
import { getSite } from "./getSite";
// team-sites-v1: members of a team site, stored as sites.team_members (jsonb)
export type TeamMember = {
  name: string; slug: string; role: "lead" | "member"; title: string;
  photo: string; phone: string; email: string; bio: string; mls_agent_id: string; initials: string; cutout?: boolean;
};

const slugify = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const s = (v: unknown) => String(v ?? "").trim();

export function getTeamMembers(site: any): TeamMember[] {
  const raw = Array.isArray(site?.team_members) ? site.team_members : [];
  return raw
    .filter((m: any) => m && s(m.name) && m.active !== false)
    .map((m: any, i: number) => {
      const name = s(m.name);
      return {
        name,
        slug: s(m.slug) || slugify(name),
        role: m.role === "lead" ? "lead" : "member",
        title: s(m.title) || "REALTOR\u00AE",
        photo: (m.photo_style === "cutout" && s(m.photo_cutout)) ? s(m.photo_cutout) : s(m.photo || m.photo_url),
        cutout: m.photo_style === "cutout" && !!s(m.photo_cutout),
        phone: s(m.phone),
        email: s(m.email),
        bio: s(m.bio),
        mls_agent_id: s(m.mls_agent_id),
        initials: name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase(),
        _i: i,
      } as TeamMember & { _i: number };
    })
    .sort((a: any, b: any) => (a.role === "lead" ? 0 : 1) - (b.role === "lead" ? 0 : 1) || a._i - b._i);
}

export const isTeamSite = (site: any) => getTeamMembers(site).length > 1;
export const getTeamMember = (site: any, slug: string) => getTeamMembers(site).find((m) => m.slug === slugify(slug)) || null;
// team-pages-v1: same domain resolution as terms.astro, plus hra.localhost
export async function getRequestSite(Astro: any) {
  const fwd = Astro.request.headers.get("x-forwarded-host") || Astro.request.headers.get("host") || Astro.url.hostname;
  const requestDomain = String(fwd).split(",")[0].trim().replace(/^www\./, "").split(":")[0].toLowerCase();
  const preview = String(Astro.url.searchParams.get("siteDomain") || "").trim().toLowerCase().replace(/^www\./, "");
  const isLocal = ["localhost", "127.0.0.1"].includes(requestDomain);
  const domain = isLocal && preview ? preview : requestDomain.replace(/\.localhost$/, ".bc.realestate");
  const site = await getSite(domain);
  return { site, qs: isLocal && preview ? `?siteDomain=${encodeURIComponent(preview)}` : "" };
}
// team-listings-v1: active listings where a team member is a listing agent (matched by board agent ID only)
const tagCity = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function getMemberListings(site: any, members: TeamMember[]) {
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const markets = Array.isArray(site?.secondary_markets) ? site.secondary_markets.map((m: any) => tagCity(typeof m === "string" ? m : m?.city)) : [];
  const cities = new Set([tagCity(site?.primary_city || site?.city), ...markets].filter(Boolean));
  members = await withAgentIds(sb, members);
  const byMember: Record<string, any[]> = {};

  await Promise.all(members.map(async (m) => {
    const id = String(m.mls_agent_id || "").trim();
    if (!id) { byMember[m.slug] = []; return; }
    const { data, error } = await sb.from("listing_rows").select("*").eq("status", "A")
      .contains("raw", { agents: [{ boardAgentId: id }] })
      .order("listed_at", { ascending: false }).limit(24);
    if (error) console.error("Team listings query failed:", error.message);
    byMember[m.slug] = (data || []).filter((r: any) => !cities.size || cities.has(tagCity(r.normalized_city)));
  }));

  const all: any[] = [];
  const seen = new Set<string>();
  for (const m of members) for (const r of byMember[m.slug] || []) {
    if (!seen.has(String(r.id))) { seen.add(String(r.id)); all.push(r); }
  }
  all.sort((a, b) => new Date(b.listed_at || 0).getTime() - new Date(a.listed_at || 0).getTime());
  return { byMember, all };
}
// team-sales-v1: recent sales where a member was a listing agent (no prices - those stay out of public pages)
export async function getMemberSales(members: TeamMember[], limit = 6) {
  members = await withAgentIds(createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY), members);
  const ids = [...new Set(members.map((m) => String(m.mls_agent_id || "").trim()).filter(Boolean))];
  if (!ids.length) return [];
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await sb.from("sold_listings")
    .select("mls_number, address, city, normalized_area, raw_area, normalized_type, beds, baths, sqft, sold_date, image_url")
    .overlaps("agent_ids", ids)
    .order("sold_date", { ascending: false })
    .limit(limit);
  if (error) { console.error("Team sales query failed:", error.message); return []; }
  return data || [];
}
// agent-id-fallback-v1: the MLS agent ID wins; if it's missing, look it up from the agent's email in the listing data
export async function agentIdFromEmail(sb: any, email: string) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return "";
  const { data } = await sb.from("listing_rows").select("raw").contains("raw", { agents: [{ email: e }] }).limit(1);
  const a = ((data?.[0]?.raw?.agents) || []).find((x: any) => String(x?.email || "").trim().toLowerCase() === e);
  return String(a?.boardAgentId || "").trim();
}
async function withAgentIds(sb: any, members: TeamMember[]) {
  return Promise.all(members.map(async (m) => {
    if (String(m.mls_agent_id || "").trim() || !m.email) return m;
    const id = await agentIdFromEmail(sb, m.email).catch(() => "");
    return id ? { ...m, mls_agent_id: id } : m;
  }));
}