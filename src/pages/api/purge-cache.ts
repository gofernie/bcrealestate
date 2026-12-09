// cache-purge-v1: lets the localhost admin clear production's cache after a save (both share one database).
import type { APIRoute } from "astro";
import { purgeCache } from "@netlify/functions";
import { purgeToken, isPurgeTag } from "../../lib/cachePurge";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const res = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });
  if (request.headers.get("x-purge-token") !== purgeToken(import.meta.env.SUPABASE_SERVICE_ROLE_KEY)) return res(403, { ok: false });
  let tags: string[] = [];
  try { const b = await request.json(); tags = (Array.isArray(b?.tags) ? b.tags : []).filter(isPurgeTag).slice(0, 40); } catch {}
  if (!tags.length) return res(400, { ok: false, error: "no tags" });
  if (import.meta.env.DEV) return res(200, { ok: true, skipped: "dev" });
  try { await purgeCache({ tags }); } catch (e) { console.error("purge-cache failed", e); return res(500, { ok: false }); }
  return res(200, { ok: true, tags });
};
