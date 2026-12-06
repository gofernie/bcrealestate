// home-worth-funnel v1: daily neighbourhood-update run, called by netlify/functions/home-worth-updates-schedule (needs DRIP_SECRET).
// ?dry=1 = report only. ?id=<home_worth_leads id>&force=1 = send that one now (testing).
import type { APIRoute } from "astro";
import { runHomeWorthUpdates } from "../../lib/homeWorthUpdates";
export const prerender = false;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request, url }) => {
  const secret = env("DRIP_SECRET");
  if (!secret || request.headers.get("x-drip-secret") !== secret) return json({ ok: false, error: "Unauthorized" }, 401);
  try {
    const p = url.searchParams;
    const log = await runHomeWorthUpdates({ dry: p.get("dry") === "1", id: p.get("id") || undefined, email: p.get("email") || undefined, force: p.get("force") === "1" });
    return json({ ok: true, count: log.length, log });
  } catch (e: any) { return json({ ok: false, error: e?.message || "Run failed" }, 500); }
};
