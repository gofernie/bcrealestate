// press-portal v1: "email me a sign-in link". Same answer whether or not the email is approved (no account probing).
import type { APIRoute } from "astro";
import { pressDb, cleanEmail, isEmail, json, sendPressLink, siteOrigin } from "../../../lib/press";
export const prerender = false;

export const POST: APIRoute = async ({ request, url }) => {
  const b: any = await request.json().catch(() => ({}));
  const email = cleanEmail(b.email);
  if (!isEmail(email)) return json({ ok: false, error: "Enter a valid email." }, 400);
  const db = pressDb();
  const { data: c } = await db.from("press_contacts").select("*").eq("email", email).maybeSingle();
  if (c?.status === "approved") {
    const since = new Date(Date.now() - 10 * 60000).toISOString();
    const { count } = await db.from("press_tokens").select("token_hash", { count: "exact", head: true }).eq("contact_id", c.id).gte("created_at", since);
    if ((count || 0) >= 3) return json({ ok: true }); // max 3 links per 10 min
    await sendPressLink(c, siteOrigin(url));
  }
  return json({ ok: true });
};
