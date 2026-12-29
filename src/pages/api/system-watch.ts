// system-status-v1: called every 15 minutes by netlify/functions/system-watch-schedule (needs DRIP_SECRET)
import type { APIRoute } from "astro";
import { watch } from "../../lib/systemStatus";
export const prerender = false;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request }) => {
  const secret = env("DRIP_SECRET");
  if (!secret || request.headers.get("x-drip-secret") !== secret) return json({ ok: false, error: "Unauthorized" }, 401);
  try { return json({ ok: true, ...(await watch()) }); }
  catch (e: any) { console.error("system-watch", e); return json({ ok: false, error: String(e?.message || e) }, 500); }
};
