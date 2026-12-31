// gulf-islands-v1: adds the Gulf Islands market to the database. Safe to run more than once.
//   node scripts/add-gulf-islands.mjs           1) puts the market in the refresh schedule (run after the code is deployed)
//   node scripts/add-gulf-islands.mjs --site    2) once listings are in: makes bc.realestate/gulf-islands and saves the island boundaries
//   add --check to either to see what it would do without saving anything
// Boundaries: data/gulf-islands-areas.json, from OpenStreetMap (© OpenStreetMap contributors), about 350 m past the shoreline.
import "dotenv/config";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const check = process.argv.includes("--check"), makeSite = process.argv.includes("--site");
const must = ({ data, error }) => { if (error) { console.error("Stopped:", error.message); process.exit(1); } return data; };
const save = async (label, run) => { if (check) return console.log("Would save:", label); must(await run()); console.log("Saved:", label); };

if (!makeSite) {
  const had = must(await db.from("listing_markets").select("id, enabled, last_success_at").ilike("city", "gulf islands"));
  const row = { enabled: true, refresh_priority: 60, updated_at: new Date().toISOString() };
  await save("Gulf Islands in the listing schedule", () => had.length ? db.from("listing_markets").update(row).eq("id", had[0].id) : db.from("listing_markets").insert({ city: "gulf islands", ...row }));
  console.log("Next: wait for the next scheduled refresh, then run this again with --site.");
  process.exit(0);
}

const { count, error } = await db.from("listing_rows").select("id", { count: "exact", head: true }).eq("status", "A").eq("normalized_city", "gulf islands");
if (error) { console.error("Stopped:", error.message); process.exit(1); }
console.log(`${count} Gulf Islands listings are in.`);
if (count < 150) { console.log("That's too few (about 290 expected), so the page wasn't made. Try again after the next refresh."); process.exit(1); }

let site = must(await db.from("sites").select("id").eq("domain", "bc.realestate").eq("city", "gulf-islands"))[0];
if (!site) {
  const [like] = must(await db.from("sites").select("*").eq("domain", "bc.realestate").eq("city", "columbia-valley")); // same kind of page: one market, several towns
  if (!like) { console.error("Stopped: couldn't find the Columbia Valley page to copy the settings from."); process.exit(1); }
  const { id, created_at, updated_at, ...row } = like;
  Object.assign(row, { city: "gulf-islands", primary_city: "gulf-islands", site_name: "Gulf Islands Homes", accent_color: "#2f6f73", hero_images_by_city: { "gulf-islands": [] }, hero_image_url: null, hero_images: [] });
  delete row.featured_listing_mls; delete row.featured_listing_images; // left out, so the table's own defaults apply
  await save("page bc.realestate/gulf-islands", async () => { const r = await db.from("sites").insert(row).select("id").single(); site = r.data; return r; });
}
if (site?.id) {
  const [now] = must(await db.from("sites").select("featured_listing_mls, hero_image_url").eq("id", site.id));
  if (!now.featured_listing_mls && !now.hero_image_url) await save("hero photo: a new island home every day", () => db.from("sites").update({ featured_listing_mls: "daily" }).eq("id", site.id));
}
const [nanaimo] = must(await db.from("sites").select("id").eq("domain", "bc.realestate").eq("city", "nanaimo"));
const have = new Set(must(await db.from("area_boundaries").select("city, area_slug").in("city", ["gulf-islands", "nanaimo"])).map((r) => `${r.city}/${r.area_slug}`));
for (const [slug, a] of Object.entries(JSON.parse(fs.readFileSync("data/gulf-islands-areas.json", "utf8")))) {
  const city = slug === "protection-island" ? "nanaimo" : "gulf-islands", site_id = city === "nanaimo" ? nanaimo?.id : site?.id;
  if (have.has(`${city}/${slug}`)) { console.log("Already there:", a.name); continue; } // never overwrites an edited boundary or its copy
  await save(`boundary: ${a.name}`, () => db.from("area_boundaries").insert({ site_id, city, area_slug: slug, area_name: a.name, polygon_geojson: a.polygon, center_lat: a.lat, center_lng: a.lng }));
}
console.log(check ? "Nothing was saved." : "Done: https://bc.realestate/gulf-islands/");
