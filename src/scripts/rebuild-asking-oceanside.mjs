// asking-oceanside-v1: rebuild asking history after the Oceanside mapping was added to compute_board_asking.
// Weekly estimated history from 2024-10-06, then the daily (non-estimated) rows since nightly started, then rollups.
// Writes to Supabase market_ticks only. Usage: node src/scripts/rebuild-asking-oceanside.mjs [weeklyFrom] [weeklyTo] [--weekly-only]
//   e.g. older history only: node src/scripts/rebuild-asking-oceanside.mjs 2016-01-03 2024-10-06 --weekly-only
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const WEEKLY_FROM = process.argv[2] || "2024-10-06";
const WEEKLY_ONLY = process.argv.includes("--weekly-only");
const DAILY_FROM = "2026-11-13"; // first non-estimated nightly row
const WEEKLY_TO = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : DAILY_FROM;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d) => d.toISOString().slice(0, 10);

async function call(p_day, p_backfill) {
  for (let t = 1; t <= 5; t++) {
    const { error } = await sb.rpc("compute_board_asking", { p_day, p_backfill });
    if (!error) return;
    console.warn(`${p_day} failed, retry ${t}/5: ${error.message}`);
    await sleep(4000 * t);
  }
  throw new Error(`${p_day} failed after retries`);
}

const today = new Date(); today.setUTCHours(0, 0, 0, 0);
const weeks = [];
for (let d = new Date(WEEKLY_FROM + "T00:00:00Z"); iso(d) < WEEKLY_TO; d.setUTCDate(d.getUTCDate() + 7)) weeks.push(iso(d));
for (let i = 0; i < weeks.length; i++) {
  await call(weeks[i], true);
  if (i % 10 === 0 || i === weeks.length - 1) console.log(`weekly ${weeks[i]} (${i + 1}/${weeks.length})`);
  await sleep(1000);
}
if (!WEEKLY_ONLY) for (let d = new Date(DAILY_FROM + "T00:00:00Z"); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
  await call(iso(d), false);
  console.log(`daily ${iso(d)}`);
  await sleep(1000);
}
const { error } = await sb.rpc("build_region_rollups", { p_from: WEEKLY_FROM });
if (error) throw error;

const { data } = await sb.from("market_ticks").select("day,ask_index,actives,backfilled").eq("ticker", "PAR").gte("day", WEEKLY_ONLY ? "2024-08-01" : "2026-08-01").lte("day", WEEKLY_ONLY ? "2024-11-15" : "2099-01-01").order("day");
const yr = [];
for (let from = 0; ; from += 1000) {
  const { data: pg } = await sb.from("market_ticks").select("day,actives").eq("ticker", "PAR").order("day").range(from, from + 999);
  if (!pg?.length) break; yr.push(...pg); if (pg.length < 1000) break;
}
const firstOfYear = {}; for (const r of yr) firstOfYear[r.day.slice(0, 4)] ??= r.actives;
console.log("first-week actives by year:", Object.entries(firstOfYear).map(([y, a]) => `${y}:${a}`).join("  "));
console.table(data.map((r) => ({ day: r.day, ask: Math.round(r.ask_index), actives: r.actives, est: r.backfilled })));
