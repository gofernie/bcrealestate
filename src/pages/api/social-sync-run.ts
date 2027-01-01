// social-connect-v1: called by netlify/functions/social-sync-schedule (needs DRIP_SECRET).
import type { APIRoute } from "astro";
import { syncDue } from "../../lib/socialSync";
export const prerender = false;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request }) => {
  const secret = String(import.meta.env.DRIP_SECRET || process.env.DRIP_SECRET || "").trim();
  if (!secret || request.headers.get("x-drip-secret") !== secret) return json({ ok: false, error: "Unauthorized" }, 401);
  try { return json({ ok: true, log: await syncDue() }); } catch (e: any) { return json({ ok: false, error: e?.message || "Run failed" }, 500); }
};
