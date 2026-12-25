// morning-text v1: called by netlify/functions/morning-schedule (needs DRIP_SECRET). ?dry=1 = build the texts without sending. ?site_id= limits to one site.
import type { APIRoute } from "astro";
import { runMorning } from "../../lib/morning";
export const prerender = false;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request, url }) => {
  const secret = env("DRIP_SECRET");
  if (!secret || request.headers.get("x-drip-secret") !== secret) return json({ ok: false, error: "Unauthorized" }, 401);
  try {
    const log = await runMorning({ dry: url.searchParams.get("dry") === "1", siteId: url.searchParams.get("site_id") || undefined, testDomain: url.searchParams.get("test_domain") || undefined, testTo: url.searchParams.get("test_to") || undefined }); // morning-email-v1
    return json({ ok: true, log });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Run failed" }, 500);
  }
};
