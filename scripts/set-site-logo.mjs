// Sets a site's header logo from an .svg file. Same steps as Upload logo in the site settings.
// node scripts/set-site-logo.mjs <domain> <city> <file.svg>          (add --check to only look)
import "dotenv/config";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const [domain, city, file] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!domain || !city || !file) { console.log("Use: node scripts/set-site-logo.mjs <domain> <city> <file.svg>"); process.exit(1); }
const stop = (m) => { console.log("STOPPED:", m); process.exit(1); };
const svg = readFileSync(file);
if (!/\.svg$/i.test(file) || !svg.includes("<svg")) stop("that file isn't an .svg");
const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: rows, error } = await db.from("sites").select("id, site_name, logo_url").eq("domain", domain).eq("city", city);
if (error) stop(error.message);
if (rows.length !== 1) stop(`found ${rows.length} sites for ${domain} / ${city}, expected 1`);
const site = rows[0];
console.log(`${site.site_name}: logo now = ${site.logo_url || "none (plain text name)"}`);
if (process.argv.includes("--check")) process.exit(0);
const path = `sites/${site.id}/logo-${Date.now()}.svg`;
const up = await db.storage.from("public-images").upload(path, svg, { contentType: "image/svg+xml", upsert: false });
if (up.error) stop(up.error.message);
const url = db.storage.from("public-images").getPublicUrl(path).data.publicUrl;
const saved = await db.from("sites").update({ logo_url: url }).eq("id", site.id).select("logo_url");
if (saved.error || saved.data?.length !== 1) stop(saved.error?.message || "nothing was saved");
console.log("SAVED:", url);
