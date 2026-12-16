// ski-alerts-v1: called every 5 minutes by netlify/functions/ski-alerts-schedule (needs DRIP_SECRET).
// ?dry=1 = show what would be sent, change nothing. ?force=morning = send the morning report now (testing).
import type { APIRoute } from "astro";
import { runSkiAlerts } from "../../lib/skiAlerts";
export const prerender = false;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request, url }) => {
  const secret = env("DRIP_SECRET");
  if (!secret || request.headers.get("x-drip-secret") !== secret) return json({ ok: false, error: "Unauthorized" }, 401);
  try {
    return json({ ok: true, ...(await runSkiAlerts({ dry: url.searchParams.get("dry") === "1", force: url.searchParams.get("force") || undefined })) });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Run failed" }, 500);
  }
};
