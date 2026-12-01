import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
export const prerender = false;

const MODES = ["visit", "hour", "day", "week"];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);

const check = async (cookies: any, siteId: string) => {
  const me = await getAdminUser(cookies);
  if (!me) return { error: json({ error: "Not signed in" }, 401) };
  if (!/^[0-9a-f-]{36}$/i.test(siteId)) return { error: json({ error: "Bad site" }, 400) };
  const sb = db();
  const allowed = await allowedSiteIds(sb, me);
  if (allowed && !allowed.includes(siteId)) return { error: json({ error: "Not found" }, 404) };
  return { sb };
};

export const GET: APIRoute = async ({ url, cookies }) => {
  const siteId = String(url.searchParams.get("siteId") || "");
  const c: any = await check(cookies, siteId);
  if (c.error) return c.error;
  const { data, error } = await c.sb.from("sites").select("hero_rotation").eq("id", siteId).maybeSingle();
  if (error) return json({ error: "Add the hero_rotation column in Supabase first." }, 500);
  return json({ mode: MODES.includes(data?.hero_rotation) ? data.hero_rotation : "day" });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  let body: any = {};
  try { body = await request.json(); } catch {}
  const siteId = String(body.siteId || "");
  const mode = String(body.mode || "");
  if (!MODES.includes(mode)) return json({ error: "Bad mode" }, 400);
  const c: any = await check(cookies, siteId);
  if (c.error) return c.error;
  const { error } = await c.sb.from("sites").update({ hero_rotation: mode }).eq("id", siteId);
  if (error) return json({ error: "Couldn't save. Has the hero_rotation column been added?" }, 500);
  return json({ ok: true, mode });
};