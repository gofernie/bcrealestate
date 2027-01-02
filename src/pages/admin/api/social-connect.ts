// social-connect-v1: GET ?site= starts "Connect Facebook and Instagram"; Facebook's answer comes back here through /api/social-callback.
import type { APIRoute } from "astro";
import { randomUUID } from "node:crypto";
import { META_APPROVED, ON, loginUrl, makeState, metaReady, pagesFromCode, readState, seal, socialDb } from "../../../lib/socialSync";
export const prerender = false;
const COOKIE = "social_connect";

export const GET: APIRoute = async ({ url, locals, cookies }) => {
  const acc: any = (locals as any).adminAccess || {};
  const go = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const back = (site: string, msg: string, more = "") => go(`/admin/social-feed?site=${encodeURIComponent(site)}&note=${encodeURIComponent(msg)}${more}`);
  const canSite = (sid: any) => !!sid && (acc.isPlatformAdmin || (Array.isArray(acc.siteIds) && acc.siteIds.includes(String(sid))));
  const q = url.searchParams;

  if (!q.has("state")) {
    const site = String(q.get("site") || "");
    if (!canSite(site)) return back("", "Pick one of your sites first.");
    if ((locals as any).crmDemo) return back(site, "Connecting accounts is turned off in the demo.");
    if (!metaReady() || !(META_APPROVED || acc.realPlatformAdmin || acc.isPlatformAdmin)) return back(site, "Connecting isn't switched on yet.");
    const nonce = randomUUID();
    cookies.set(COOKIE, nonce, { path: "/", httpOnly: true, sameSite: "lax", secure: !import.meta.env.DEV, maxAge: 15 * 60 });
    return go(loginUrl(url.origin, makeState({ s: site, u: acc.userId, o: url.origin, n: nonce })));
  }

  // back from Facebook: it has to be the same person, in the same browser, who pressed the button
  const st = readState(q.get("state")), nonce = cookies.get(COOKIE)?.value || "";
  cookies.delete(COOKIE, { path: "/" });
  if (!st || !nonce || st.n !== nonce || st.u !== acc.userId || !canSite(st.s)) return back(st?.s || "", "That didn't go through. Press Connect again.");
  if (!q.get("code")) return back(st.s, "Nothing was connected. You can try again any time.");
  try {
    const pages = await pagesFromCode(String(q.get("code")), url.origin);
    if (!pages.length) return back(st.s, "Facebook didn't share any Pages. It has to be a Page you manage, not a personal profile. Press Connect again and tick your Page when Facebook asks.");
    const db = socialDb();
    await db.from("site_social_accounts").delete().eq("site_id", st.s).eq("status", "choose");
    const { data: have } = await db.from("site_social_accounts").select("id,platform,account_id,page_id").eq("site_id", st.s).in("status", ON);
    const rows = pages.flatMap((p: any) => [{ platform: "facebook", account_id: p.id, name: p.name, page_id: p.id, token: p.token }, ...(p.ig ? [{ platform: "instagram", account_id: p.ig.id, name: p.ig.name, page_id: p.id, token: p.token }] : [])]);
    const known = (r: any) => (have || []).find((h: any) => h.platform === r.platform && h.account_id === r.account_id);
    // connecting again just refreshes what's already there
    const again = rows.filter(known);
    for (const r of again) await db.from("site_social_accounts").update({ name: r.name, token: seal(r.token), last_error: null, last_sync: null }).eq("id", known(r).id);
    const one = pages.length === 1;
    const fresh = rows.filter((r: any) => !known(r)).map((r: any) => ({ ...r, token: seal(r.token), site_id: st.s, status: one ? "on" : "choose" }));
    if (fresh.length) { const { error } = await db.from("site_social_accounts").insert(fresh); if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? "Do the one-time setup on this page first." : error.message); }
    return one || !fresh.length ? back(st.s, "Connected.", "&sync=1") : back(st.s, "Connected. Now pick which Page is for this website.");
  } catch (e: any) { console.error("[social-connect]", e?.message || e); return back(st.s, "Facebook said: " + String(e?.message || "something went wrong").slice(0, 200)); }
};
