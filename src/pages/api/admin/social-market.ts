import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser } from "../../../lib/guideAccess";
import { getMarketPulse } from "../../../lib/marketPulse";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const COLS = "month_start,new_listings,active_listings,sales,median_sold_price,median_single_family_sold_price,median_days_on_market,average_sale_to_list_ratio";

export const GET: APIRoute = async ({ url, cookies }) => {
  if (!(await getAdminUser(cookies))) return json({ error: "Not signed in" }, 401);
  const city = String(url.searchParams.get("city") || "").trim().toLowerCase();
  if (!city) return json({ error: "Pick a town" }, 400);
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const spaced = city.replace(/-/g, " ");
  const keys = Array.from(new Set([city, spaced, city.replace(/\s+/g, "-"), spaced.replace(/\b\w/g, (m) => m.toUpperCase())]));

  let rows: any[] = [];
  for (const col of ["city", "market_city", "normalized_city", "city_key"]) {
    const { data, error } = await sb.from("market_monthly_stats").select(COLS).in(col, keys).order("month_start", { ascending: false }).limit(50);
    if (!error && data?.length) { rows = data; break; }
  }
  const now = new Date();
  const cut = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (now.getUTCDate() < 15 ? 1 : 0), 1)).toISOString().slice(0, 10);
  rows = rows.filter((r) => String(r.month_start).slice(0, 10) < cut);
  const byMonth = new Map(rows.map((r) => [String(r.month_start).slice(0, 10), r]));
  const med = (x: any) => Number(x?.median_single_family_sold_price || x?.median_sold_price || 0) || null;

  const months = rows.slice(0, 36).map((r) => {
    const m = String(r.month_start).slice(0, 10);
    const d = new Date(m + "T12:00:00Z");
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    const ly: any = byMonth.get(d.toISOString().slice(0, 10));
    return { month: m, sales: r.sales ?? null, salesLY: ly?.sales ?? null, median: med(r), medianLY: med(ly), active: r.active_listings ?? null, newListings: r.new_listings ?? null, ratio: r.average_sale_to_list_ratio == null ? null : Math.round((Number(r.average_sale_to_list_ratio) <= 2 ? Number(r.average_sale_to_list_ratio) * 100 : Number(r.average_sale_to_list_ratio)) * 10) / 10, dom: r.median_days_on_market ?? null };
  });

  let verdict = "";
  try { const p: any = await getMarketPulse(sb, city); verdict = p?.marketPulseRead?.headline || ""; } catch {}
  return json({ months, verdict });
};