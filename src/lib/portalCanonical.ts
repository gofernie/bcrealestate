// portal-canonical-v1: bc.realestate is the home of the data pages (areas, home types, market intel).
// Agent sites show the same pages, so on an agent domain those pages name the bc.realestate copy as canonical:
// Google then ranks the portal for them and does not treat the agent site as a duplicate. Guides, About, the agent
// home page and anything else in the agent's own voice keep their own URL.
export const PORTAL_ORIGIN = "https://bc.realestate";

export function isAgentSite(site: any): boolean {
  const d = String(site?.domain || "").trim().toLowerCase().replace(/^www\./, "");
  return Boolean(d) && d !== "bc.realestate";
}

export function portalUrl(path: string): string {
  let p = "/" + String(path || "").split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  return PORTAL_ORIGIN + p;
}

// The bc.realestate site for a city (agent sites and the portal both have rows in "sites").
export async function portalSiteId(supabase: any, city: string): Promise<string | null> {
  try {
    const { data } = await supabase.from("sites").select("id").eq("domain", "bc.realestate").ilike("city", String(city || "").replace(/-/g, " ")).limit(1);
    return data?.[0]?.id || null;
  } catch { return null; }
}
