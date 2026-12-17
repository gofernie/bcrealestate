// login-setup-v1: GET /api/login-setup?t=… → a fresh "choose your password" link for an agent (see lib/loginSetup.ts).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { readLoginSetup } from "../../lib/loginSetup";
export const prerender = false;

const page = (title: string, text: string, status = 200) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
  <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f4ef;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2a2a}
  main{max-width:440px;margin:24px;padding:28px 30px;background:#fff;border:1px solid #e4e0d6;border-radius:14px}h1{font-size:1.3rem;margin:0 0 8px}p{margin:0;line-height:1.5;color:#52606d}</style></head>
  <body><main><h1>${title}</h1><p>${text}</p></main></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

export const GET: APIRoute = async ({ url }) => {
  const t = url.searchParams.get("t");
  if (t === "test-only" || t === "preview") return page("Test link: works in the real email", "This was a test send, so the login link is a placeholder and nobody's login was changed. In the email the agent gets, this button opens a page where they choose their own password, then they're signed in to their admin.");
  const p = readLoginSetup(t);
  if (!p) return page("This link has expired", "Your login set-up link is no longer valid. Reply to the email you got it in and we'll send a fresh one.", 410);
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: u } = await sb.auth.admin.getUserById(p.u);
  if (!u?.user || String(u.user.email || "").toLowerCase() !== p.e.toLowerCase()) return page("This link has changed", "This login was moved to a different email address. Reply to the email you got it in and we'll send a fresh one.", 410);
  const origin = /localhost/.test(url.hostname) ? url.origin : "https://bc.realestate";
  const { data, error } = await sb.auth.admin.generateLink({ type: "recovery", email: p.e, options: { redirectTo: `${origin}/reset-password` } });
  const link = (data as any)?.properties?.action_link;
  if (error || !link) return page("Something went wrong", "We couldn't open your login set-up just now. Please try the link again in a minute.", 500);
  return new Response(null, { status: 302, headers: { location: link, "cache-control": "no-store" } });
};
