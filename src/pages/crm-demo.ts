// crm-demo-v1: /crm-demo?t=<signed token> signs the visitor in as the site's demo agent and opens their own contact in the CRM.
// The crm_demo cookie then locks the session to that one contact (see crmDemoBlock in middleware).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "../lib/supabaseServer";
import { readCrmDemo, CRM_DEMO_COOKIE } from "../lib/crmDemo";
export const prerender = false;

const page = (msg: string, status = 400) => new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>CRM demo</title><body style="font-family:system-ui;max-width:520px;margin:15vh auto;padding:0 20px;color:#2b2b2b"><h1 style="font-size:20px">CRM demo</h1><p>${msg}</p></body>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  // crm-demo-v1: /crm-demo?end=1 signs out of the demo and clears the lock
  if (url.searchParams.get("end")) {
    try { await createSupabaseServerClient(cookies).auth.signOut(); } catch {}
    cookies.delete(CRM_DEMO_COOKIE, { path: "/" });
    return redirect("/login", 303);
  }
  const raw = url.searchParams.get("t") || "";
  const demo = readCrmDemo(raw);
  if (!demo) return page("This demo link has expired or isn't valid. Ask Chris for a new one.");
  const admin = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: site } = await admin.from("sites").select("agent_id, domain").eq("id", demo.s).maybeSingle();
  if (!site || site.agent_id !== demo.u) return page("This demo isn't set up anymore.");
  const { data: u } = await admin.auth.admin.getUserById(demo.u);
  const email = u?.user?.email;
  if (!email) return page("The demo login is missing.");
  const { data: link, error: lErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = (link as any)?.properties?.hashed_token;
  if (lErr || !tokenHash) return page("Couldn't start the demo session. " + (lErr?.message || ""), 500);
  const sb = createSupabaseServerClient(cookies);
  let { error: vErr } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
  if (vErr) ({ error: vErr } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" as any }));
  if (vErr) return page("Couldn't sign in to the demo. " + vErr.message, 500);
  // pitch-log-v1: count the sign-in on their latest pitch
  try {
    const { data: lp } = await admin.from("agent_pitches").select("id, demo_visits").eq("site_id", demo.s).order("sent_at", { ascending: false }).limit(1).maybeSingle();
    if (lp) await admin.from("agent_pitches").update({ demo_visits: (lp.demo_visits || 0) + 1, last_demo_at: new Date().toISOString() }).eq("id", lp.id);
  } catch {}
  const secure = !import.meta.env.DEV;
  cookies.set(CRM_DEMO_COOKIE, raw, { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: Math.max(60, Math.floor((demo.x - Date.now()) / 1000)) });
  const code = String(import.meta.env.DEMO_ACCESS_CODE || "");
  if (code) cookies.set("demo_access", code, { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: 2592000 }); // the link stands in for the site password
  // pitch-all-links-v1: the pitch email's feature links land on that screen of their own demo
  const NEXT: Record<string, string> = { sessions: "/admin/intent-sessions", shortlists: "/shortlists", social: "/admin/social" };
  if (url.searchParams.get("next") === "cma") { // pitch-cma-link-v1
    const m = String(url.searchParams.get("mls") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20);
    const sk = String(url.searchParams.get("skip") || "").replace(/[^A-Za-z0-9,]/g, "").slice(0, 400);
    return redirect(`/admin/cma?site_id=${encodeURIComponent(demo.s)}${m ? `&mls=${m}` : ""}${sk ? `&skip=${sk}` : ""}`, 303);
  }
  if (url.searchParams.get("next") === "email") return redirect(`/admin/person?site_id=${encodeURIComponent(demo.s)}&key=${encodeURIComponent(demo.k)}&compose=1`, 303); // compose-link-v1
  const nx = NEXT[String(url.searchParams.get("next") || "")];
  if (nx) return redirect(`${nx}?site_id=${encodeURIComponent(demo.s)}`, 303);
  return redirect(`/admin/person?site_id=${encodeURIComponent(demo.s)}&key=${encodeURIComponent(demo.k)}`, 303);
};
