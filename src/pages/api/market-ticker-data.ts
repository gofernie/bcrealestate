import type { APIRoute } from "astro";
import { loadTickerData, tickerPayload } from "../../lib/tickerData";
export const prerender = false;

// ticker-perf-v2: chart history for the market ticker, fetched when the chart scrolls into view. CDN-cached (see middleware).
export const GET: APIRoute = async ({ url }) => {
  const city = String(url.searchParams.get("city") || "").toLowerCase().trim().slice(0, 60);
  if (!city) return new Response("{}", { status: 400, headers: { "content-type": "application/json" } });
  const d = await loadTickerData(city);
  const body = d.comp ? tickerPayload(d) : { indexes: [], series: {}, sold: {} };
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
};
