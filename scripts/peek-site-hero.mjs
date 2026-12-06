// peek-site-hero-v1: why a city page shows the hero it does. Usage:
//   node --env-file=.env scripts/peek-site-hero.mjs victoria            (bc.realestate)
//   node --env-file=.env scripts/peek-site-hero.mjs victoria some.domain
import { createClient } from "@supabase/supabase-js";

const city = String(process.argv[2] || "").trim().toLowerCase();
const domain = String(process.argv[3] || "bc.realestate").trim().toLowerCase();
if (!city) { console.error("Give a city, e.g. victoria"); process.exit(1); }
const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await db.from("sites").select("id, domain, city, primary_city, hero_rotation, hero_image_url, hero_images_by_city, featured_listing_mls, featured_listing_images, secondary_markets").eq("domain", domain);
if (error) { console.error(error.message); process.exit(1); }
const norm = (v) => String(v || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
const rows = (data || []).filter((r) => [city, "greater-victoria"].includes(norm(r.city)) || norm(r.primary_city) === city || (r.hero_images_by_city || {})[city]);
if (!rows.length) console.log(`No ${domain} site row for ${city}. Rows on this domain: ${(data || []).map((r) => r.city).join(", ")}`);
for (const r of rows) {
  const fi = typeof r.featured_listing_images === "string" ? JSON.parse(r.featured_listing_images || "{}") : r.featured_listing_images || {};
  console.log(`\n== site ${r.id}  city=${r.city}  primary_city=${r.primary_city ?? "-"}  rotation=${r.hero_rotation ?? "day"}`);
  console.log(`hero photo list for "${city}":`, JSON.stringify((r.hero_images_by_city || {})[city] || [], null, 1));
  console.log(`featured home: ${r.featured_listing_mls || "-"}`);
  console.log(`featured "Use as hero" photo (wins over the list if set):`, JSON.stringify(fi.hero || null));
  console.log(`hero_image_url (last-resort fallback): ${r.hero_image_url || "-"}`);
}
