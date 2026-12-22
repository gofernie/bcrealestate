import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: idx } = await sb.from("market_indexes").select("ticker, prop_type, area_slug, parent_ticker, weight, ref_sqft, min_sales").like("ticker", "FRN%").order("ticker");
console.log("INDEXES"); console.table(idx);
const { data: mm } = await sb.from("market_months").select("ticker, month, sold_index, sold_count, thin, method").like("ticker", "FRN%").gte("month", "2026-08-01").order("month").order("ticker");
console.log("MONTHS Aug-Nov"); console.table(mm.map(r => ({ ...r, sold_index: Math.round(r.sold_index || 0) })));
const { data: sl } = await sb.from("sold_listings").select("normalized_type, city, market_city, sold_date, sold_price").gte("sold_date", "2026-08-01").or("city.ilike.fernie,market_city.ilike.fernie");
const t = {}; for (const r of sl || []) { const k = `${String(r.sold_date).slice(0,7)} ${r.normalized_type}`; t[k] = (t[k] || 0) + 1; }
console.log("FEED SALES Aug+ by month/type"); console.table(Object.entries(t).sort().map(([k, n]) => ({ k, n })));
