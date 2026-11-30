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