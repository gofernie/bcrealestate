// peek-listing-tax-v1: where does a listing's property tax live? Prints every tax-looking field in our stored copy
// (listing_rows.raw) and in Repliers' full listing. Usage:
//   node --env-file=.env scripts/peek-listing-tax.mjs <MLS number>
import { createClient } from "@supabase/supabase-js";

const arg = process.argv.slice(2).join(" ").trim();
let mls = arg;
if (!arg) { console.error("Give an MLS number, e.g. node --env-file=.env scripts/peek-listing-tax.mjs 10364123"); process.exit(1); }

function find(obj, path = "", out = []) {
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      const p = path ? `${path}.${k}` : k;
      if (/tax|assess/i.test(k) && (v == null || typeof v !== "object")) out.push(`${p} = ${JSON.stringify(v)}`);
      else if (/tax|assess/i.test(k)) out.push(`${p} = ${JSON.stringify(v).slice(0, 300)}`);
      if (v && typeof v === "object") find(v, p, out);
    }
  } else if (typeof obj === "string" && /property tax|taxes/i.test(obj) && path) out.push(`${path} mentions taxes: ${obj.slice(0, 200)}`);
  return out;
}

const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
// peek-listing-tax-v2: an address works too ("1720 Richardson")
const byAddr = !/^[A-Za-z]?\d{5,}[A-Za-z]{0,3}$/.test(arg);
let q = db.from("listing_rows").select("mls_number, address, normalized_city, raw, description").limit(1);
q = byAddr ? q.ilike("address", `%${arg.replace(/\s+/g, "%")}%`).eq("status", "A") : q.eq("mls_number", arg);
const { data: rows, error } = await q;
if (rows?.[0]) mls = String(rows[0].mls_number);
if (error) { console.error(error.message); process.exit(1); }
const row = rows?.[0];
console.log(`\n== Our copy (listing_rows) ==`);
if (!row) console.log("Not found.");
else {
  console.log(`${row.address} · ${row.normalized_city} · board ${row.raw?.boardId ?? "?"}`);
  const hits = find(row.raw, "raw");
  console.log(hits.length ? hits.join("\n") : "No tax fields in raw.");
  if (/tax/i.test(String(row.description || ""))) console.log("Description mentions tax: " + String(row.description).match(/.{0,80}tax.{0,80}/i)?.[0]);
}

const base = process.env.REPLIERS_BASE_URL || "https://api.repliers.io", key = process.env.REPLIERS_API_KEY;
for (const board of [row?.raw?.boardId, 86, 25].filter((v, i, a) => v != null && a.indexOf(v) === i)) {
  const r = await fetch(`${base}/listings?boardId=${board}&mlsNumber=${encodeURIComponent(mls)}&listings=true`, { headers: { "REPLIERS-API-KEY": key } });
  const j = await r.json().catch(() => ({}));
  const l = (j.listings || [])[0];
  console.log(`\n== Repliers, board ${board} (${r.status}) ==`);
  if (!l) { console.log("Not found."); continue; }
  const hits = find(l, "listing");
  console.log(hits.length ? hits.join("\n") : "No tax fields.");
}
