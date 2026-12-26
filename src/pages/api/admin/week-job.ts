// week-post-v1: Done / Skip / Swap / Undo for the Post job on admin Home
import type { APIRoute } from "astro";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { sbAdmin } from "../../../lib/crm";
import { setWeekPost } from "../../../lib/weekPost";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Please sign in again." }, 401);
  const body: any = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId || ""), action = String(body?.action || "");
  if (!/^[0-9a-f-]{36}$/i.test(siteId) || !["done", "skip", "undo", "swap"].includes(action)) return json({ error: "Something was missing. Refresh and try again." }, 400);
  const allowed = await allowedSiteIds(sbAdmin(), me);
  if (allowed && !allowed.includes(siteId)) return json({ error: "Not found" }, 404);
  try {
    const error = await setWeekPost(siteId, action as any);
    return error ? json({ error }, 500) : json({ ok: true });
  } catch (e: any) { return json({ error: e?.message || "That didn't save. Try again." }, 500); }
};
