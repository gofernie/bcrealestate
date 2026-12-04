// add-parksville-demo-guide: copy the Nanaimo demo guide from Tammy's template site as a Parksville guide on one demo site.
// Dry run (prints the converted text to check):  node scripts/add-parksville-demo-guide.mjs --to coryvanwormer.bc.realestate
// Write:                                          add --go
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const arg = (k) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : ""; };
const to = arg("to"), go = process.argv.includes("--go");
if (!to) { console.log("Usage: node scripts/add-parksville-demo-guide.mjs --to <demo domain> [--go]"); process.exit(1); }

const TEMPLATE_SITE_ID = "5e501142-4f44-4128-bc20-9360fcd49ebc"; // tammygalvin.bc.realestate
const SRC_SLUG = "how-much-are-houses-in-nanaimo-bc";
const NEW_SLUG = "how-much-are-houses-in-parksville-bc";
const DROP = ["id", "created_at", "updated_at", "site_id", "ai_status", "ai_draft", "ai_error", "ai_started_at", "ai_notes"];

const { data: g } = await sb.from("guide_pages").select("*").eq("site_id", TEMPLATE_SITE_ID).eq("slug", SRC_SLUG).maybeSingle();
if (!g) { console.log("Template guide not found on Tammy's site."); process.exit(1); }
const { data: dest } = await sb.from("sites").select("id, domain").eq("domain", to).maybeSingle();
if (!dest) { console.log("No site " + to); process.exit(1); }
const { data: have } = await sb.from("guide_pages").select("id").eq("site_id", dest.id).eq("slug", NEW_SLUG).limit(1);
if (have?.length) { console.log("Already there: /parksville/guides/" + NEW_SLUG); process.exit(0); }

// Swap the city everywhere in the guide's text and blocks (Nanaimo -> Parksville, nanaimo -> parksville, NANAIMO -> PARKSVILLE)
const row = { ...g };
for (const k of DROP) delete row[k];
let json = JSON.stringify(row).replace(/Nanaimo/g, "Parksville").replace(/nanaimo/g, "parksville").replace(/NANAIMO/g, "PARKSVILLE");
const out = JSON.parse(json);
out.site_id = dest.id; out.city = "parksville"; out.slug = NEW_SLUG; out.status = "live";

// Print every text value so local references that don't fit Parksville can be spotted before writing
const texts = [];
(function walk(v, path) {
  if (typeof v === "string") { if (v.length > 20 && !/^https?:|^[0-9a-f-]{36}$/.test(v)) texts.push(`${path}: ${v.replace(/\s+/g, " ").slice(0, 400)}`); }
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
})(out, "");
console.log(`"${out.title}" -> ${dest.domain}/parksville/guides/${NEW_SLUG}\n`);
console.log(texts.join("\n\n"));
if (!go) { console.log("\nDry run. Check the text above, then add --go to write."); process.exit(0); }
const { error } = await sb.from("guide_pages").insert(out);
console.log(error ? "FAILED: " + error.message : `\nAdded: https://${dest.domain}/parksville/guides/${NEW_SLUG}`);
