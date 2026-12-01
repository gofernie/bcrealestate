const DEFAULT_AGENT_LINE = "Chris Crump, REALTOR\u00AE \u00B7 460 Realty";
const DEFAULT_ACCENT = "#e8a33d";

export function stripText(s: unknown): string {
  if (typeof s !== "string") return "";
  return s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[#*_`>]/g, "").replace(/\s+/g, " ").trim();
}
function firstSentence(s: unknown, max = 150): string {
  const t = stripText(s);
  if (!t) return "";
  const m = t.match(/^(.{20,}?[.!?])(\s|$)/);
  let out = m ? m[1] : t;
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, "") + "\u2026";
  return out;
}
function slugify(s: unknown): string {
  return String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function photoUrl(p: any): string {
  if (!p) return "";
  if (typeof p === "string") return p;
  return p.url || p.src || p.hero || p.inline || "";
}
function firstPhoto(photos: any): string {
  let arr = photos;
  if (typeof arr === "string") { try { arr = JSON.parse(arr); } catch { return ""; } }
  return Array.isArray(arr) && arr.length ? photoUrl(arr[0]) : "";
}

export async function getBranding(sb: any, siteId: string) {
  let site: any = null, agent: any = null;
  if (siteId) { const { data } = await sb.from("sites").select("*").eq("id", siteId).maybeSingle(); site = data; }
  if (site?.agent_id) { const { data } = await sb.from("agents").select("*").eq("id", site.agent_id).maybeSingle(); agent = data; }
  const name = stripText(agent?.name || agent?.full_name || agent?.display_name || [agent?.first_name, agent?.last_name].filter(Boolean).join(" "));
  const brokerage = stripText(agent?.brokerage || agent?.brokerage_name || site?.brokerage || site?.brokerage_name || "");
  const agentLine = name ? `${name}, REALTOR\u00AE${brokerage ? ` \u00B7 ${brokerage}` : ""}` : DEFAULT_AGENT_LINE;
  const domain = String(site?.domain || "bc.realestate").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const accent = /^#[0-9a-f]{6}$/i.test(String(site?.accent_color || "")) ? site.accent_color : DEFAULT_ACCENT;
  const agentPhoto = String(agent?.photo_url || agent?.headshot_url || agent?.photo || agent?.image_url || agent?.avatar_url || agent?.headshot || site?.agent_photo_url || "");
  const phone = stripText(agent?.phone || agent?.mobile || agent?.cell || site?.agent_phone || site?.phone || "");
  const logoUrl = String(site?.logo_url || agent?.logo_url || "");
  return { site, name, agentLine, hasAgent: !!name, missingBrokerage: !!name && !brokerage, domain, accent, photoUrl: agentPhoto, phone, logoUrl };
}

export async function getSocialInfo(sb: any, kind: "intent" | "guide", page: any) {
  const b = await getBranding(sb, page?.site_id || "");
  const city = slugify(page?.city);
  const path = kind === "guide" ? `/${city}/guides/${page?.slug}` : `/${city}/${page?.slug}`;
  const url = `https://${b.domain}${path}`;
  const tag = (src: string) => `${url}?utm_source=${src}&utm_medium=social`;
  const headline = stripText(kind === "guide" ? page?.title : (page?.card_title || page?.hero_heading || page?.seo_heading));
  const sub = kind === "guide"
    ? firstSentence(page?.meta_description || page?.neighbourhood_copy)
    : firstSentence(page?.intro_copy || page?.seo_intro || page?.meta_description);
  const eyebrow = stripText(page?.eyebrow || [page?.area, page?.city].filter(Boolean).join(", "));
  const image = page?.hero_image_url || page?.interscroller_img || firstPhoto(page?.photos) || b.site?.hero_image_url || "";
  return {
    kind, agentName: b.name, logoUrl: b.logoUrl, photoUrl: b.photoUrl, phone: b.phone, slug: String(page?.slug || "post"), headline, sub, eyebrow, image, accent: b.accent, agentLine: b.agentLine,
    hasAgent: b.hasAgent, missingBrokerage: b.missingBrokerage,
    url, displayUrl: b.domain + path, siteId: page?.site_id || "", city: page?.city || "",
    urls: { facebook: tag("facebook"), linkedin: tag("linkedin"), instagram: tag("instagram") },
  };
}