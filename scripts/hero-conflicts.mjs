// hero-conflicts-v1: city pages where a featured home's "Use as hero" photo is hiding the hero photo you picked.
//   node --env-file=.env scripts/hero-conflicts.mjs           (list only)
//   node --env-file=.env scripts/hero-conflicts.mjs --clear   (remove those leftover "Use as hero" photos)
import { createClient } from "@supabase/supabase-js";

const CLEAR = process.argv.includes("--clear");
const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const norm = (v) => String(v || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v || "{}") : v && typeof v === "object" ? { ...v } : {}; } catch { return {}; } };
const urls = (v) => (Array.isArray(v) ? v.filter((u) => /^https?:\/\//.test(String(u || "").trim())) : []);

const { data, error } = await db.from("sites").select("id, domain, city, hero_images_by_city, featured_listing_images, secondary_markets");
if (error) { console.error(error.message); process.exit(1); }
let found = 0;
for (const s of data || []) {
  const list = s.hero_images_by_city || {};
  // main city: featured_listing_images.hero vs the city's photo list
  const fi = parse(s.featured_listing_images), main = norm(s.city);
  const mainFix = fi.hero && urls(list[main]).length;
  // secondary markets: each market's images.hero vs that market's photo list
  const sm = Array.isArray(s.secondary_markets) ? s.secondary_markets : [];
  const smHits = sm.filter((m) => parse(m?.images).hero && urls(list[norm(m?.city)]).length);
  if (!mainFix && !smHits.length) continue;
  if (mainFix) { found++; console.log(`${s.domain}  /${main}  (site ${s.id})`); }
  for (const m of smHits) { found++; console.log(`${s.domain}  /${norm(m.city)}  (secondary market on site ${s.id})`); }
  if (CLEAR) {
    const upd = {};
    if (mainFix) { delete fi.hero; upd.featured_listing_images = fi; }
    if (smHits.length) upd.secondary_markets = sm.map((m) => { if (!smHits.includes(m)) return m; const im = parse(m.images); delete im.hero; return { ...m, images: im }; });
    const { error: e } = await db.from("sites").update(upd).eq("id", s.id);
    console.log(e ? `   failed: ${e.message}` : "   cleared");
  }
}
console.log(found ? `\n${found} page(s) where "Use as hero" hides your hero photo.${CLEAR ? "" : " Add --clear to remove those leftovers."}` : "No conflicts: every page with a hero photo list shows it.");
