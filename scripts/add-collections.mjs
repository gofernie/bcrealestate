// Adds the collections in a data file to one town's page. Skips any that are already there, so it's safe to run again.
// node scripts/add-collections.mjs bc.realestate gulf-islands data/gulf-islands-collections.json          (add --check to only look)
import "dotenv/config";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
const [domain, city, file] = process.argv.slice(2).filter((a) => !a.startsWith("--")), check = process.argv.includes("--check");
const stop = (m) => { console.error("Stopped:", m); process.exit(1); };
if (!file) stop("use: node scripts/add-collections.mjs <domain> <city> <file.json>");
const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: sites, error } = await db.from("sites").select("id, site_name").eq("domain", domain).eq("city", city);
if (error || sites.length !== 1) stop(error?.message || `found ${sites.length} sites for ${domain} / ${city}, expected 1`);
const { data: have, error: e2 } = await db.from("intent_pages").select("slug").eq("site_id", sites[0].id).eq("city", city);
if (e2) stop(e2.message);
const taken = new Set(have.map((p) => p.slug)); let added = 0;
for (const [i, { filter, ...p }] of JSON.parse(fs.readFileSync(file, "utf8")).entries()) {
  if (taken.has(p.slug)) { console.log("Already there:", p.hero_heading); continue; }
  if (!check) { const { error: e } = await db.from("intent_pages").insert({ site_id: sites[0].id, city, is_published: true, lifestyle_angle: "category", sort_order: have.length + i + 1, ...p, ...filter }); if (e) stop(`${p.slug}: ${e.message} (${added} added before this)`); }
  added++; console.log(check ? "Would add:" : "Added:", p.hero_heading);
}
console.log(`${added} ${check ? "to add" : "added"} to ${sites[0].site_name}.`);
