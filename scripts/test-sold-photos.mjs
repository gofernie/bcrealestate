// test-sold-photos: does Repliers return photos for sold listings we have no photo for?
// node scripts/test-sold-photos.mjs "582 Rosehill" "550 Bradley" "24 Prideaux" "1633 Dufferin"
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const key = Object.entries(process.env).find(([k, v]) => /^REPLIERS\w*KEY$/i.test(k) && v)?.[1];
if (!key) { console.log("No REPLIERS*KEY in .env"); process.exit(1); }
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const terms = process.argv.slice(2);
for (const t of terms) {
  const { data } = await sb.from("sold_listings").select("mls_number, address, sold_date, sold_price").ilike("address", `%${t}%`).order("sold_date", { ascending: false }).limit(3);
  if (!data?.length) { console.log(`\n${t}: not found in sold_listings`); continue; }
  for (const r of data) {
    const url = new URL("https://api.repliers.io/listings");
    url.searchParams.set("mlsNumber", r.mls_number); url.searchParams.set("boardId", "25"); url.searchParams.set("status", "U");
    const res = await fetch(url, { headers: { "REPLIERS-API-KEY": key } });
    const j = await res.json().catch(() => ({}));
    const l = (j.listings || [])[0];
    console.log(`\n${r.address}  MLS ${r.mls_number}  sold ${r.sold_date} $${r.sold_price}`);
    console.log(`  Repliers: HTTP ${res.status} · ${l ? `${(l.images || []).length} photos` : "no listing returned"}${l?.images?.[0] ? ` · first: https://cdn.repliers.io/${l.images[0]}?class=small` : ""}`);
  }
}
