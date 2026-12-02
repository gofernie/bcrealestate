import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
import { polishVoice } from "../../../lib/trendPolish";
export const prerender = false;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  let b: any = {}; try { b = await request.json(); } catch {}
  const s = (x: unknown) => String(x || "").trim().slice(0, 1500);
  const r = await polishVoice({ obs: s(b.obs), why: s(b.why), example: s(b.example), advice: s(b.advice) }, { topic: s(b.topic).slice(0, 80), city: s(b.city).slice(0, 60), user: me.user, siteId: s(b.site_id), mode: b.mode === "listing" ? "listing" : "trend" });
  return json(r, "error" in r ? 400 : 200);
};
