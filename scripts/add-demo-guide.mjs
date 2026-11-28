// add-demo-guide: copy the demo guide(s) from Tammy's template site onto every agent demo site in the same city.
// Dry run:  node scripts/add-demo-guide.mjs
// Write:    node scripts/add-demo-guide.mjs --go
// Skips sites that already have it, and sites whose main city doesn't match the guide's city.
import { createClient } from "@supabase/supabase-js";
import fs from "fs";

const TEMPLATE_SITE_ID = "5e501142-4f44-4128-bc20-9360fcd49ebc"; // tammygalvin.bc.realestate
const SLUGS = ["how-much-are-houses-in-nanaimo-bc"];
const DROP = ["id", "created_at", "updated_at", "site_id", "ai_status", "ai_draft", "ai_error", "ai_started_at", "ai_notes"];

for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const go = process.argv.includes("--go");
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: guides } = await sb.from("guide_pages").select("*").eq("site_id", TEMPLATE_SITE_ID).in("slug", SLUGS);
if (!guides?.length) { console.log("Couldn't find the demo guide on Tammy's site."); process.exit(1); }
const { data: sites } = await sb.from("sites").select("id, domain, city, primary_city").ilike("domain", "%.bc.realestate").neq("id", TEMPLATE_SITE_ID).order("domain");
let added = 0;
for (const g of guides) {
  console.log(`\n"${g.title}" (${g.city})`);
  for (const s of sites || []) {
    const city = String(s.primary_city || s.city || "").toLowerCase().trim().replace(/\s+/g, "-");
    if (city !== g.city) { console.log(`  skip (main city is ${city || "none"})  ${s.domain}`); continue; }
    const { data: have } = await sb.from("guide_pages").select("id").eq("site_id", s.id).eq("city", g.city).eq("slug", g.slug).limit(1);
    if (have?.length) { console.log(`  already there   ${s.domain}`); continue; }
    if (!go) { console.log(`  would add       ${s.domain}  →  /${g.city}/guides/${g.slug}`); continue; }
    const row = { ...g }; for (const k of DROP) delete row[k];
    row.site_id = s.id; row.status = "live";
    const { error } = await sb.from("guide_pages").insert(row);
    if (error) console.log(`  FAILED          ${s.domain}: ${error.message}`); else { added++; console.log(`  added           ${s.domain}`); }
  }
}
console.log(go ? `\nDone: added ${added}.` : `\nDry run. Add --go to write.`);
