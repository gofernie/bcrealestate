// Read-only: compares the feed's November 2026 firm deals with the Matrix counts from Dec 24. Saves nothing.
import { createClient } from "@supabase/supabase-js";
import { pendingMls, fetchCities } from "../src/lib/pendingSales.mjs";
const KEY = process.env.REPLIERS_API_KEY;
const FROM = "2026-11-01", TO = "2026-11-30";
const GV = ["Victoria", "Saanich", "Oak Bay", "Esquimalt", "Langford", "Colwood", "View Royal", "Sidney", "Sooke", "Central Saanich", "North Saanich", "Metchosin", "Highlands"];
const AREAS = [["Nanaimo", ["Nanaimo"], 84, 33], ["Parksville/Qualicum", fetchCities("parksville"), 42, 28], ["Duncan/Cowichan", fetchCities("duncan"), 51, 19], ["Greater Victoria", GV, 250, 146]];
const ask = (cities) => async (params) => {
  const p = new URLSearchParams(params);
  for (const c of cities) p.append("city", c);
  p.set("boardId", "25"); p.set("type", "sale"); p.append("class", "Residential"); p.append("class", "Condo");
  for (let a = 1; ; a++) {
    const r = await fetch(`https://api.repliers.io/listings?${p}`, { headers: { "REPLIERS-API-KEY": KEY } });
    const b = await r.json();
    if (r.ok) { if (b.unrecognizedParams?.length) console.log("Feed ignored:", b.unrecognizedParams.join(", ")); return b; }
    if (a === 4 || (r.status !== 429 && r.status < 500)) throw new Error(`Feed ${r.status}: ${JSON.stringify(b).slice(0, 200)}`);
    await new Promise((s) => setTimeout(s, 1500 * a));
  }
};
const out = [];
for (const [name, cities, mSold, mPend] of AREAS) {
  const req = ask(cities);
  const sold = await req(new URLSearchParams({ status: "U", lastStatus: "Sld", minSoldDate: FROM, maxSoldDate: TO, resultsPerPage: "1", fields: "mlsNumber" }));
  const n = {};
  for (const st of ["Sc", "Sce", "Cs", "Pc"]) n[st] = (await pendingMls(req, FROM, TO, [st])).size;
  const bySold = await req(new URLSearchParams({ status: "U", lastStatus: "Sc", minSoldDate: FROM, maxSoldDate: TO, resultsPerPage: "1", fields: "mlsNumber" }));
  const all = await req(new URLSearchParams({ status: "U", lastStatus: "Sc", resultsPerPage: "3", fields: "mlsNumber,lastStatus,listDate,soldDate,timestamps" }));
  if (name === "Nanaimo") console.log("Dates on 3 Nanaimo pendings:", JSON.stringify((all.listings || []).map((l) => ({ mls: l.mlsNumber, listed: l.listDate, sold: l.soldDate, ...l.timestamps })), null, 1));
  out.push({ area: name, "feed completed": Number(sold.count || 0), "Matrix completed": mSold, "Sc by off-market date": n.Sc, "Sc by sold date": Number(bySold.count || 0), "Matrix pending": mPend, "Sc all dates": Number(all.count || 0), Sce: n.Sce, Cs: n.Cs, Pc: n.Pc });
}
console.table(out);
const db = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await db.from("market_monthly_stats").select("city,month_start,sales").in("city", ["nanaimo", "parksville", "qualicum beach", "qualicum-beach", "duncan", "victoria", "langford", "saanich"]).gte("month_start", "2025-11-01").order("month_start");
if (error) console.log(error.message);
const t = {};
for (const r of data || []) (t[r.city] ||= {})[String(r.month_start).slice(2, 7)] = r.sales;
console.log("Saved on the site now (sales by month):");
console.table(t);
