import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data } = await sb.from("market_ticks").select("day,ask_index,actives,backfilled").eq("ticker", "PAR").gte("day", "2024-04-01").lte("day", "2024-08-01").order("day");
console.table(data.map(r => ({ day: r.day, ask: Math.round(r.ask_index), actives: r.actives, est: r.backfilled })));
