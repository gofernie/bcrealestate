// weather-chip-v1: tiny JSON for the fernie.homes header chip (CDN-cached 30 min)
import type { APIRoute } from "astro";
import { weatherFernie } from "../../lib/weatherFernie";
export const prerender = false;
export const GET: APIRoute = async () => {
  const w = await weatherFernie();
  const body = w.ok && w.town ? { ok: true, temp: w.town.temp, label: w.town.label, kind: w.town.kind, snow24: Math.round(w.snowNext24) } : { ok: false };
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "Netlify-CDN-Cache-Control": "public, durable, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
};
