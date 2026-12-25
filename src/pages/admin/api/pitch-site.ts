// pitch-site-v1: the simple agent pitch. Pick a demo site → readiness checklist + drafted email (site card, highlights,
// "set up your login" link) → send. Sending also moves the demo login to the agent's real email so the link works.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { renderSiteEmail, plainSiteEmail } from "../../../lib/pitchSiteEmail";
import { signLoginSetup } from "../../../lib/loginSetup";
export const prerender = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const title = (s: string) => String(s || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const LOGIN_TOKEN = "{{LOGIN}}";
const DAYS = 30;

const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function load(sb: any, siteId: string) {
  const { data: site } = await sb.from("sites").select("*").eq("id", siteId).maybeSingle();
  if (!site) return null;
  let agent: any = null, login: any = null;
  if (site.agent_id) {
    const { data } = await sb.from("agents").select("*").eq("id", site.agent_id).maybeSingle();
    agent = data;
    try { const { data: u } = await sb.auth.admin.getUserById(site.agent_id); login = u?.user || null; } catch {}
  }
  const { data: pages } = await sb.from("intent_pages").select("nav_label, hero_heading, slug, featured_rank, is_published").eq("site_id", siteId).eq("is_published", true);
  const ranked = (pages || []).slice().sort((a: any, b: any) => (Number(a.featured_rank) || 999) - (Number(b.featured_rank) || 999));
  const label = (p: any) => String(p.nav_label || String(p.hero_heading || "").split("|")[0] || p.slug || "").replace(/\s+/g, " ").trim();
  return { site, agent, login, collections: ranked.map(label).filter(Boolean) };
}

function checklist(x: any) {
  const { site, agent, login, collections } = x;
  const realEmail = String(agent?.email || "").trim();
  const loginEmail = String(login?.email || "");
  const isDemoLogin = /@demo\.bc\.realestate$/i.test(loginEmail);
  const items = [
    { ok: !!String(site.agent_name || agent?.name || "").trim(), label: "Agent name", note: site.agent_name || agent?.name || "Missing" },
    { ok: !!(site.agent_photo || site.agent_photo_url || agent?.photo_url || site.headshot_url), label: "Photo", note: "Headshot on the agent card" },
    { ok: !!String(site.about_text || "").trim(), label: "Bio", note: "Settings → Bio" },
    { ok: !!String(site.agent_phone || site.phone || agent?.phone || "").trim(), label: "Phone", note: site.agent_phone || site.phone || agent?.phone || "Missing" },
    { ok: collections.length >= 8, label: "Collections", note: `${collections.length} published${collections.length < 8 ? " (8 fills the home page grid)" : ""}` },
    { ok: EMAIL.test(realEmail), label: "Agent's real email", note: realEmail || "Not on file, type it below" },
    { ok: !!env("DEMO_ACCESS_CODE"), label: "Demo access code", note: env("DEMO_ACCESS_CODE") ? "Set" : "DEMO_ACCESS_CODE is not set" },
  ];
  const loginState = !site.agent_id ? "No login linked to this site" : isDemoLogin ? "Demo login. Sending moves it to the agent's email." : login?.last_sign_in_at ? `Active: ${loginEmail}, ${login.app_metadata?.last_active ? `last in their admin ${new Date(login.app_metadata.last_active).toLocaleString("en-CA", { timeZone: "America/Edmonton", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : `last typed their password ${String(login.last_sign_in_at).slice(0, 10)}`}` : `Set to ${loginEmail}, not signed in yet`;
  return { items, loginState, realEmail, loginEmail, isDemoLogin };
}

function draft(x: any) {
  const { site, agent, collections } = x;
  const name = String(site.agent_name || agent?.name || "").trim();
  const first = name.split(/\s+/)[0] || "there";
  const city = title(site.primary_city || site.city || "your area");
  const picks = collections.filter((c: string) => !/^(homes|condos|townhomes|land)$/i.test(c)).slice(0, 3);
  const pickText = picks.length ? picks.join(", ").replace(/, ([^,]*)$/, " and $1") : "Ocean View Homes and First-Time Buyers";
  const me = env("DEFAULT_AGENT_NAME") || "Chris Crump";
  const phone = env("DEFAULT_AGENT_PHONE") || "250-619-0390";
  const subject = `Built you something, ${first}`;
  const body = [
    `Hi ${first},`,
    "",
    "I've been building a website platform for agents and set one up for you to try. It's private for now, so use the password on the card below.",
    "",
    "[[SITE]]",
    "",
    "## Built for what buyers actually do: look at homes",
    `Most agent sites make people fight a search form. Yours opens straight onto every active listing in ${city}, and browsing feels like an app:`,
    "• Fast, simple search: Area, type, price, beds and baths up top, with results that update as they go. No logins or pop-ups in the way.",
    "• Big photos, one tap: Each home opens full-screen with every photo, then Next to the home after it, so they can flip through a whole search in a minute.",
    "• List or map: Switch to the map to see exactly where everything is.",
    "• Love, Like or Nope: Visitors sort homes as they browse, then save the search and get emailed new matches, and you see what they're interested in.",
    `• Collections and area pages: Ready-made searches like ${pickText}, plus neighbourhood pages with prices and stats that update daily.`,
    "• Great on a phone: Built mobile-first, because that's where most people look.",
    "",
    "## Turns visitors into clients",
    "• Home worth: Sellers get an instant estimate on your site, and you get the lead.",
    "• Your name everywhere: Your photo, contact and Ask a question on every page and every listing.",
    "",
    "## Tools behind it",
    "• CMA in minutes: Value any home from recent sales, read the listing photos for condition, and send the client a clean share link.",
    "• Client CRM: See which homes your buyers are looking at, save their searches, and send market updates with live charts.",
    "• Shortlists: Send a client a hand-picked set of homes they can Love, Like or Nope.",
    "• Posts & guides: Turn the market data into social posts and local guides for your site.",
    "",
    "## Content that's actually yours",
    "Search engines and buyers both reward the same thing: local knowledge nobody else has. Every agent site with the same copied blurbs looks the same, to people and to Google.",
    "• AI does the heavy lifting: It drafts guides and posts from real market data: prices, days on market, what's selling where.",
    "• You make it unique: Add your own words. A story from a recent deal, what you'd tell a friend about a street, why a neighbourhood suits certain buyers. That's what keeps each article original and worth reading.",
    "> A few sentences of your own in every piece is the difference between content that ranks and content that gets ignored.",
    "",
    "## Your own admin",
    `You can change your bio, pages and settings yourself. **[Set up your login](${LOGIN_TOKEN})**. It takes a minute and you choose your own password. Then sign in any time at ${site.domain}/login.`,
    "",
    "It's in private beta while I finish the board approvals, so honest feedback is the most useful thing you could give me.",
    "---",
    "Happy to walk you through it over coffee.",
    "",
    me.split(/\s+/)[0],
    phone,
  ].join("\n");
  return { subject, body };
}

export const POST: APIRoute = async ({ request, locals, url }) => {
  if (!(locals as any)?.adminAccess?.isPlatformAdmin) return json({ ok: false, error: "Platform admins only." }, 403);
  let b: any = {};
  try { b = await request.json(); } catch {}
  const siteId = String(b.site_id || "");
  if (!UUID.test(siteId)) return json({ ok: false, error: "Pick a site." }, 400);
  const sb = db();
  const x = await load(sb, siteId);
  if (!x) return json({ ok: false, error: "Site not found." }, 404);
  const card = { domain: String(x.site.domain || ""), password: env("DEMO_ACCESS_CODE"), accent: String(x.site.accent_color || "") };

  if (b.action === "prepare") {
    const c = checklist(x);
    return json({ ok: true, domain: card.domain, name: x.site.agent_name || x.agent?.name || "", ...c, collections: x.collections.slice(0, 12), ...draft(x) });
  }

  const subject = String(b.subject || "").trim().slice(0, 200);
  const text = String(b.body || "").replace(/\r/g, "").trim();
  if (b.action === "preview") {
    const t = text.split(LOGIN_TOKEN).join(`https://bc.realestate/api/login-setup?t=preview`);
    return json({ ok: true, html: renderSiteEmail(t, card) });
  }

  if (b.action === "send") {
    const myName = env("DEFAULT_AGENT_NAME") || "Chris Crump", myEmail = env("DEFAULT_AGENT_EMAIL") || "chris@crump.ca";
    const to = (b.to === "__me__" ? myEmail : String(b.to || "")).trim().toLowerCase();
    if (!EMAIL.test(to)) return json({ ok: false, error: "Enter the agent's email." }, 400);
    if (!subject || !text) return json({ ok: false, error: "Needs a subject and a message." }, 400);
    const rkey = env("RESEND_API_KEY"); if (!rkey) return json({ ok: false, error: "RESEND_API_KEY is not set." }, 500);
    const selfTest = [myEmail.toLowerCase(), "chris@crump.ca"].includes(to);
    let setupUrl = "";
    if (text.includes(LOGIN_TOKEN)) {
      if (selfTest) {
        setupUrl = `${url.origin.includes("localhost") ? url.origin : "https://bc.realestate"}/api/login-setup?t=test-only`; // a test to yourself never moves the agent's login
      } else {
        if (!x.site.agent_id || !x.login) return json({ ok: false, error: "This site has no login account to hand over." }, 400);
        if (String(x.login.email || "").toLowerCase() !== to) {
          const { error: uErr } = await sb.auth.admin.updateUserById(x.site.agent_id, { email: to, email_confirm: true, user_metadata: { ...(x.login.user_metadata || {}), demo: false } });
          if (uErr) return json({ ok: false, error: "Couldn't move the login to " + to + ": " + uErr.message }, 400);
        }
        await sb.from("agents").update({ email: to }).eq("id", x.site.agent_id);
        const base = url.origin.includes("localhost") ? url.origin : "https://bc.realestate";
        setupUrl = `${base}/api/login-setup?t=${signLoginSetup({ u: x.site.agent_id, e: to, x: Date.now() + DAYS * 86400000 })}`;
      }
    }
    const final = setupUrl ? text.split(LOGIN_TOKEN).join(setupUrl) : text;
    const senderDomain = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
    const from = `${myName} <${myName.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, "") || "chris"}@${senderDomain}>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${rkey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], ...(b.bcc_me ? { bcc: [myEmail] } : {}), reply_to: myEmail, subject, text: plainSiteEmail(final, card), html: renderSiteEmail(final, card) }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return json({ ok: false, error: j?.message || "Resend error " + r.status }, 502);
    if (!selfTest) {
      try {
        await sb.from("agent_pitches").insert({ site_id: siteId, domain: card.domain || null, agent_name: String(x.site.agent_name || x.agent?.name || "").slice(0, 120) || null, sent_to: to, subject, channel: "email", provider_id: j.id || null, notes: setupUrl ? "Site pitch + login" : "Site pitch" });
      } catch (e) { console.error("pitch-site log failed", e); }
    }
    return json({ ok: true, from, to, login: setupUrl ? (selfTest ? "test" : "moved") : "none" });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
