// add-demo-guide: put the sample "Why I love living in <city>" guide on every agent demo site (name.bc.realestate).
// Dry run:  node scripts/add-demo-guide.mjs
// Write:    node scripts/add-demo-guide.mjs --go
// Skips sites that already have it, so it's safe to run again.
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import { demoGuide } from "../src/lib/demoGuide.mjs";

for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const go = process.argv.includes("--go");
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: sites, error } = await sb.from("sites").select("id, site_name, domain, city, primary_city").ilike("domain", "%.bc.realestate").order("site_name");
if (error) { console.log(error.message); process.exit(1); }
let added = 0;
for (const s of sites || []) {
  const city = String(s.primary_city || s.city || "").toLowerCase().trim().replace(/\s+/g, "-");
  if (!city) { console.log(`  skip (no city)  ${s.domain}`); continue; }
  const g = demoGuide(city);
  const { data: have } = await sb.from("guide_pages").select("id").eq("site_id", s.id).eq("city", city).eq("slug", g.slug).limit(1);
  if (have?.length) { console.log(`  already there   ${s.domain}`); continue; }
  if (!go) { console.log(`  would add       ${s.domain}  →  /${city}/guides/${g.slug}`); continue; }
  const { error: e } = await sb.from("guide_pages").insert({ site_id: s.id, city, slug: g.slug, title: g.title, eyebrow: g.eyebrow, meta_description: g.meta_description, neighbourhood_copy: g.neighbourhood_copy, status: "live", template: "custom" });
  if (e) console.log(`  FAILED          ${s.domain}: ${e.message}`); else { added++; console.log(`  added           ${s.domain}  →  /${city}/guides/${g.slug}`); }
}
console.log(go ? `\nDone: added to ${added} site(s).` : `\nDry run. Add --go to write.`);
