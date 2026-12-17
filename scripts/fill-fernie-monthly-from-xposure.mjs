// fernie-monthly-v1: build Fernie's market_monthly_stats months from the Xposure exports in data/cma-fernie
// (the CMA import fills cma_sales, but the market intel charts read market_monthly_stats).
// Usage:
//   node --env-file=.env scripts/fill-fernie-monthly-from-xposure.mjs          (dry run: compares with what's in Supabase)
//   node --env-file=.env scripts/fill-fernie-monthly-from-xposure.mjs --go     (saves months that are missing; never overwrites)
//   add --overwrite to replace existing months too (only after the dry run's numbers line up)
import fs from "node:fs";
import { parse } from "csv-parse/sync";
import { createClient } from "@supabase/supabase-js";

const GO = process.argv.includes("--go"), OVERWRITE = process.argv.includes("--overwrite");
const CITY = "fernie", DIR = "data/cma-fernie";
const read = (f) => parse(fs.readFileSync(`${DIR}/${f}`, "utf8").replace(/^﻿/, ""), { columns: true, skip_empty_lines: true, relax_column_count: true });
const num = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10) : null);
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// every listing: sold ones (off market on the sold date) and unsold ones (expired / cancelled / still active)
const sold = read("fernie_cma_sales_xposure.csv").map((r) => ({
  listed: day(r["Date Listed"]), off: day(r["Date Sold"]), sold: day(r["Date Sold"]),
  price: num(r["Price Sold"]), list: num(r["Price List"]), dom: num(r["Days On Market"]), type: String(r["Property Sub Type"] || ""),
}));
const unsold = read("fernie_unsold_listings.csv").map((r) => ({ listed: day(r.date_listed), off: day(r.date_off), sold: null, type: String(r.property_sub_type || "") }));
const all = [...sold, ...unsold].filter((r) => r.listed);

const ym = (d) => d.slice(0, 7);
const thisMonth = new Date().toISOString().slice(0, 7);
const months = [];
for (let d = new Date(Date.UTC(new Date().getUTCFullYear() - 1, new Date().getUTCMonth(), 1)); ym(d.toISOString()) < thisMonth; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(ym(d.toISOString()));

function stats(m) {
  const end = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
  const s = sold.filter((r) => r.sold && ym(r.sold) === m && r.price && r.type !== "Land");
  const sfd = s.filter((r) => r.type === "Single Family Detached");
  const ratios = s.filter((r) => r.list).map((r) => r.price / r.list).filter((x) => x > 0.5 && x < 1.5);
  return {
    city: CITY, month_start: `${m}-01`, source: "xposure",
    new_listings: all.filter((r) => ym(r.listed) === m).length,
    active_listings: all.filter((r) => r.listed <= end && (!r.off || r.off > end)).length,
    sales: s.length,
    median_sold_price: median(s.map((r) => r.price)),
    median_single_family_sold_price: median(sfd.map((r) => r.price)),
    average_sale_to_list_ratio: ratios.length ? Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 10000) / 100 : null, // ratio-pct-v1: stored as a percent (97.62), like the rest of the table
    median_days_on_market: median(s.map((r) => r.dom)),
  };
}

const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: have, error } = await db.from("market_monthly_stats").select("*").eq("city", CITY).gte("month_start", `${months[0]}-01`);
if (error) { console.error(error.message); process.exit(1); }
const inDb = new Map((have || []).map((r) => [String(r.month_start).slice(0, 7), r]));

const KEYS = ["new_listings", "active_listings", "sales", "median_sold_price", "median_single_family_sold_price", "average_sale_to_list_ratio", "median_days_on_market"];
const toSave = [];
for (const m of months) {
  const c = stats(m), d = inDb.get(m);
  console.log(`\n${m}  ${d ? "in Supabase (source " + (d.source || "?") + ")" : "MISSING"}`);
  for (const k of KEYS) console.log(`  ${k.padEnd(32)} file ${String(c[k] ?? "-").padStart(10)}   supabase ${String(d?.[k] ?? "-").padStart(10)}`);
  if (!d || OVERWRITE) toSave.push(c);
}
console.log(`\n${toSave.length ? "Would save: " + toSave.map((r) => r.month_start.slice(0, 7)).join(", ") : "Nothing to save."}`);
if (!GO) { console.log("Dry run. Check that the file numbers line up with Supabase for the months both have, then add --go."); process.exit(0); }
for (const r of toSave) {
  const { error: e } = await db.from("market_monthly_stats").upsert(r, { onConflict: "city,month_start" });
  console.log(e ? `  ${r.month_start} failed: ${e.message}` : `  ${r.month_start} saved`);
}
