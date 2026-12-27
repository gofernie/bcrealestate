// home-cards-merge-v1: make (or publish) the page behind a home page card the first time it is picked in Admin > Pages > Collections.
// Tokens: "area:<area_slug>" -> the site's "<area>-homes" page, "type:<slug>" -> its Condos / Land / ... page.
// Text already on a page is never changed; a new area page starts with what was written in Write your pages.
import { SETUP_TYPES, cityKeys, titleCase } from "./siteSetup";

const clean = (v: any) => { const s = String(v ?? "").replace(/\r\n/g, "\n").trim(); return s || null; };
export const isCardToken = (v: string) => /^(area|type):[a-z0-9-]+$/.test(v);

export async function ensureHomeCard(supabase: any, site: { id: string; city: string }, token: string): Promise<{ id?: string; error?: string }> {
  const [kind, key] = token.split(":");
  const keys = cityKeys(site.city);
  const cityName = titleCase(site.city);
  const { data: existing } = await supabase.from("intent_pages").select("id,slug,city,intro_copy,seo_long,setup_answers").eq("site_id", site.id);
  const pageCity = (existing || [])[0]?.city || String(site.city || "").toLowerCase().replace(/\s+/g, "-");
  const done = (r: any) => (r.error ? { error: r.error.message } : { id: r.data.id });

  if (kind === "area") {
    const { data: found } = await supabase.from("area_boundaries").select("id,area_slug,area_name,polygon_geojson").in("city", keys).eq("area_slug", key).limit(1);
    const bd = found?.[0];
    if (!bd) return { error: `${titleCase(key)} has no area drawn yet` };
    const name = String(bd.area_name || titleCase(key));
    const slug = `${key}-homes`;
    const ex = (existing || []).find((p: any) => p.slug === slug);
    const row: any = { area: name.toLowerCase(), polygon_geojson: bd.polygon_geojson || null, is_published: true };
    let own: any = {};
    if (!ex || (!clean(ex.intro_copy) && !clean(ex.seo_long))) {
      const { data } = await supabase.from("site_area_pages").select("intro_copy,neighbourhood_copy,seo_long,meta_description").eq("site_id", site.id).eq("area_boundary_id", bd.id).eq("is_published", true).limit(1);
      own = data?.[0] || {};
      row.intro_copy = clean(own.intro_copy);
      row.seo_long = [own.neighbourhood_copy, own.seo_long].map(clean).filter(Boolean).join("\n\n") || null;
      if (!ex?.setup_answers) row.setup_answers = {}; // marks the page as one Write your pages keeps in step
    }
    if (ex) return done(await supabase.from("intent_pages").update(row).eq("id", ex.id).select("id").single());
    return done(await supabase.from("intent_pages").insert({
      hero_heading: `Homes for Sale in ${name}`, nav_label: name, seo_heading: `Living in ${name}`,
      seo_title: `${name} Homes for Sale | ${cityName} BC`, meta_description: clean(own.meta_description) || clean(own.intro_copy),
      ...row, lifestyle_angle: "polygon", site_id: site.id, city: pageCity, slug,
    }).select("id").single());
  }

  const t = SETUP_TYPES.find((x) => x.slug === key);
  if (!t) return { error: `Unknown home type ${key}` };
  const ex = (existing || []).find((p: any) => p.slug === t.slug) || (existing || []).find((p: any) => p.slug === `${pageCity}-${t.slug}`);
  if (ex) return done(await supabase.from("intent_pages").update({ is_published: true }).eq("id", ex.id).select("id").single());
  // new: start from the bc.realestate page of the same type (its filters, never its words)
  const { data: portal } = await supabase.from("sites").select("id").eq("domain", "bc.realestate").in("city", keys).limit(1);
  const { data: tpl } = portal?.[0]?.id ? await supabase.from("intent_pages").select("*").eq("site_id", portal[0].id).in("slug", [t.slug, `${pageCity}-${t.slug}`]).limit(1) : { data: [] };
  const base: any = tpl?.[0] ? { ...tpl[0] } : { property_type: t.type, hero_heading: `${cityName} ${t.label}`, nav_label: t.label };
  for (const k of ["id", "created_at", "updated_at", "intent_page_features"]) delete base[k];
  if (!base.lifestyle_angle) base.lifestyle_angle = "category";
  for (const k of ["intro_copy", "neighbourhood_copy", "buyer_guide_copy", "seo_intro", "seo_body", "seo_long", "market_commentary"]) base[k] = null;
  for (const k of ["answers", "setup_answers", "featured_rank", "strip_rank"]) if (k in base) base[k] = null;
  return done(await supabase.from("intent_pages").insert({ ...base, is_published: true, site_id: site.id, city: pageCity, slug: t.slug }).select("id").single());
}
