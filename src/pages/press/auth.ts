// press-portal v1: redeem a one-time email link, set the press cookie.
// GET only shows a Continue button (mail scanners pre-open links and would burn a one-time token); POST redeems it.
import type { APIRoute } from "astro";
import { pressDb, hashToken, makeSessionValue, PRESS_COOKIE, esc } from "../../lib/press";
export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const t = String(url.searchParams.get("t") || "").slice(0, 80);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Press room sign-in</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#f4f3ef;color:#111}form{background:#fff;padding:32px 34px;border:1px solid #ddd;text-align:center;max-width:360px}h1{font-size:1.3rem;margin:0 0 8px}p{color:#555;margin:0 0 20px;font-size:.95rem}button{font:600 1rem system-ui;background:#111;color:#fff;border:0;padding:12px 22px;cursor:pointer}</style></head>
<body><form method="post"><input type="hidden" name="t" value="${esc(t)}"><h1>bc.realestate press room</h1><p>Continue to sign in on this device.</p><button type="submit">Continue</button></form></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
};

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData().catch(() => null);
  const t = String(form?.get("t") || "");
  if (t.length !== 43) return redirect("/press?link=bad", 303);
  const db = pressDb();
  const { data: tok } = await db.from("press_tokens").select("*").eq("token_hash", hashToken(t)).maybeSingle();
  if (!tok || tok.used_at || !(Date.parse(tok.expires_at) > Date.now())) return redirect("/press?link=expired", 303);
  const { data: c } = await db.from("press_contacts").select("*").eq("id", tok.contact_id).maybeSingle();
  if (!c || c.status !== "approved") return redirect("/press?link=bad", 303);
  await db.from("press_tokens").update({ used_at: new Date().toISOString() }).eq("token_hash", tok.token_hash);
  await db.from("press_contacts").update({ last_login_at: new Date().toISOString(), login_count: Number(c.login_count || 0) + 1 }).eq("id", c.id);
  const s = makeSessionValue(c.id);
  cookies.set(PRESS_COOKIE, s.value, { path: "/", httpOnly: true, sameSite: "lax", secure: !import.meta.env.DEV, maxAge: s.maxAge });
  return redirect("/press", 303);
};
