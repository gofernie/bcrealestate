// gulf-islands-copy-v1: saves the island write-ups in data/gulf-islands-copy.json to the shared area pages. Only fills blank fields, so edits
// made in /admin/area-copy are never replaced. Add --check to see what it would do without saving.
import "dotenv/config";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY), check = process.argv.includes("--check");
const stop = (m) => { console.error("Stopped:", m); process.exit(1); };
for (const [slug, copy] of Object.entries(JSON.parse(fs.readFileSync("data/gulf-islands-copy.json", "utf8")))) {
  const { data: row, error } = await db.from("area_boundaries").select("*").eq("city", slug === "protection-island" ? "nanaimo" : "gulf-islands").eq("area_slug", slug).maybeSingle();
  if (error || !row) stop(error?.message || `${slug} isn't in the database yet. Run add-gulf-islands.mjs --site first.`);
  const fill = Object.fromEntries(Object.entries(copy).filter(([k]) => k in row && !String(row[k] || "").trim()));
  const kept = Object.keys(copy).filter((k) => !(k in fill));
  if (Object.keys(fill).length && !check) { const { error: e } = await db.from("area_boundaries").update({ ...fill, updated_at: new Date().toISOString() }).eq("id", row.id); if (e) stop(e.message); }
  console.log(`${check ? "Would save" : "Saved"} ${row.area_name}: ${Object.keys(fill).join(", ") || "nothing new"}${kept.length ? ` (left alone: ${kept.join(", ")})` : ""}`);
}
