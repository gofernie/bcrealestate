// area-twin-v1: a neighbourhood picked for the home page has a "<area>-homes" row that holds its card's place. As a public page it
// repeats the real neighbourhood page (/city/<area>), so it 301s there and stays out of the sitemap.
// Never when it holds writing the real page doesn't have: saving that area in Write your pages copies the text over, then it redirects.
const FILTERS = ["price_min", "price_max", "beds_min", "baths_min", "min_sqft", "min_lot_sqft", "min_year", "min_kitchens", "min_parking"];
const TYPE_PAGES = new Set(["mobile-homes"]);
const key = (v: any) => String(v || "").trim().toLowerCase().replace(/\s+/g, "-");
const flat = (...v: any[]) => v.map((x) => String(x || "")).join(" ").replace(/\s+/g, " ").trim();

/** A plain neighbourhood page: no type, price, view or feature filters that would make it its own search. */
export function isPlainAreaRow(p: any): boolean {
  if (!p || !/-homes$/.test(String(p.slug || "")) || TYPE_PAGES.has(String(p.slug)) || !(p.area || p.polygon_geojson)) return false;
  if (String(p.property_type || "").trim() || String(p.view_type || "").trim() || String(p.waterfront_type || "").trim()) return false;
  if (FILTERS.some((k) => Number(p[k] || 0) > 0)) return false;
  if (Array.isArray(p.home_styles) && p.home_styles.length) return false;
  return !Object.keys(p).some((k) => (/^requires_/.test(k) || k === "primary_on_main" || /beds_same_floor$/.test(k)) && p[k] === true);
}

/** Of these intent_pages rows, the ones that only repeat a neighbourhood page: page id -> area slug. On any lookup error: none. */
export async function areaTwins(sb: any, pages: any[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const rows = (pages || []).filter((p) => p?.id && p.site_id && isPlainAreaRow(p));
  if (!rows.length) return out;
  try {
    const slugs = [...new Set(rows.map((p) => String(p.slug).replace(/-homes$/, "")))];
    const { data: areas, error } = await sb.from("area_boundaries").select("id,city,area_slug").in("area_slug", slugs);
    if (error || !areas?.length) return out;
    const { data: own, error: ownErr } = await sb.from("site_area_pages").select("site_id,area_boundary_id,intro_copy,neighbourhood_copy,seo_long,is_published").in("site_id", [...new Set(rows.map((p) => p.site_id))]).in("area_boundary_id", areas.map((a: any) => a.id));
    for (const p of rows) {
      const slug = String(p.slug).replace(/-homes$/, "");
      const a = areas.find((x: any) => x.area_slug === slug && key(x.city) === key(p.city));
      if (!a) continue;
      const text = flat(p.intro_copy, p.seo_long), extra = flat(p.seo_intro, p.seo_body, p.neighbourhood_copy, p.buyer_guide_copy);
      const o = ownErr ? null : (own || []).find((x: any) => x.site_id === p.site_id && x.area_boundary_id === a.id && x.is_published !== false);
      if (!extra && (!text || (o && text === flat(o.intro_copy, o.neighbourhood_copy, o.seo_long)))) out.set(String(p.id), slug);
    }
  } catch { return new Map(); }
  return out;
}
