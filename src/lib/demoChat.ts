// demo-chat-v1 / site-chat-v1: shared bits for the live chat widget (public API, admin API).
// Who answers a site's chat: its own agent (sites.agent_id). Demo sites (name.bc.realestate) and Chris's own sites: Chris.
import { createClient } from "@supabase/supabase-js";
import { PLATFORM_ADMIN_IDS } from "./guideAccess";

export const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
export const sbChat = () => createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
export const ONLINE_MS = 150_000; // /admin/chat heartbeats every 4s (background tabs can slow to once a minute)

export const isDemoHost = (h: string) => /^[a-z0-9-]+\.bc\.realestate$/.test(h);
export function chatHost(url: URL, referer?: string | null) {
  const h = url.hostname.replace(/^www\./, "").toLowerCase();
  if (h === "localhost" || h === "127.0.0.1") {
    /* chat-local-v1: localhost:4321/?siteDomain=fernie.homes chats as fernie.homes (the page's ?siteDomain rides on the Referer) */
    try { const d = new URL(String(referer || "")).searchParams.get("siteDomain") || url.searchParams.get("siteDomain"); if (d && /^[a-z0-9.-]+$/i.test(d)) return d.replace(/^www\./, "").toLowerCase(); } catch {}
    return "bc.realestate";
  }
  return h.replace(/\.localhost$/, ".bc.realestate");
}

export type ChatSite = { id: string; host: string; agentId: string; demo: boolean; chrisAnswers: boolean; name: string; agentName: string; agentEmail: string; city?: string };

// chat-handover-v1: once a demo's login is handed to the agent (their real email, not @demo.bc.realestate), the site's chat is theirs
const handed = (agentId: string, email: string) => !!agentId && !PLATFORM_ADMIN_IDS.has(agentId) && /@/.test(email) && !/@demo\.bc\.realestate$/i.test(email);
const hoMemo = new Map<string, { v: boolean; t: number }>();
export async function siteHandedOver(host: string): Promise<boolean> {
  const m = hoMemo.get(host); if (m && Date.now() - m.t < 300_000) return m.v;
  let v = false;
  try {
    const sb = sbChat();
    const { data } = await sb.from("sites").select("agent_id").in("domain", [host, "www." + host]).order("created_at", { ascending: true }).limit(1);
    const agentId = String(data?.[0]?.agent_id || "");
    if (agentId) { const { data: a } = await sb.from("agents").select("email").eq("id", agentId).maybeSingle(); v = handed(agentId, String(a?.email || "")); }
  } catch {}
  hoMemo.set(host, { v, t: Date.now() });
  return v;
}

export async function chatSiteFor(sb: any, host: string): Promise<ChatSite | null> {
  let { data } = await sb.from("sites").select("*").in("domain", [host, "www." + host]).order("created_at", { ascending: true }).limit(1);
  /* chat-local-v1: locally fernie.localhost reads as fernie.bc.realestate; if no site has that, use the one named fernie.* (fernie.homes) */
  if (!data?.length && /\.bc\.realestate$/.test(host)) ({ data } = await sb.from("sites").select("*").like("domain", host.split(".")[0] + ".%").order("created_at", { ascending: true }).limit(1));
  const s = data?.[0]; if (!s) return null;
  const agentId = String(s.agent_id || "");
  let name = "", agentEmail = "";
  if (agentId) { const { data: a } = await sb.from("agents").select("name, email").eq("id", agentId).maybeSingle(); name = String(a?.name || ""); agentEmail = String(a?.email || ""); }
  const demo = isDemoHost(host) && s.is_public !== true /* public-sites-v1 */ && !handed(agentId, agentEmail);
  const chrisAnswers = demo || PLATFORM_ADMIN_IDS.has(agentId) || !agentId;
  // name = who answers live; agentName = whose site it is (what the assistant calls the agent; on a demo, the demo agent)
  const agentFirst = name.split(/\s+/)[0] || "";
  return { id: String(s.id), host, agentId, demo, chrisAnswers, name: chrisAnswers ? "Chris" : (agentFirst || "us"), agentName: (demo ? agentFirst : (chrisAnswers ? "Chris" : agentFirst)) || "us", agentEmail, city: String(s.primary_city || s.city || "").toLowerCase().replace(/\s+/g, "-") }; /* bot-city-v1 */
}

const fresh = (r: any) => !!(r && !r.away && r.last_seen && Date.now() - new Date(r.last_seen).getTime() < ONLINE_MS);

// Is someone who answers this site's chat online right now?
export async function siteOnline(sb: any, site: ChatSite): Promise<boolean> {
  const ids = site.chrisAnswers ? Array.from(PLATFORM_ADMIN_IDS) : [site.agentId];
  if (!ids.length) return false;
  const { data } = await sb.from("chat_presence").select("user_id, last_seen, away").in("user_id", ids);
  return (data || []).some(fresh);
}

// a text to Chris's phone so he notices a new chat (Twilio, same account as the news SMS)
export async function smsChris(body: string) {
  const sid = env("TWILIO_ACCOUNT_SID"), token = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_FROM_NUMBER") || env("NEWS_SMS_FROM"), to = env("NEWS_ADMIN_PHONE");
  if (!sid || !token || !from || !to) { console.error("chat sms: Twilio settings missing", { sid: !!sid, token: !!token, from: !!from, to: !!to }); return false; }
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 600) }),
  }).catch((e) => { console.error("chat sms failed", e?.message); return null; });
  if (r && !r.ok) console.error("chat sms rejected", r.status, await r.text().catch(() => ""));
  return !!r?.ok;
}

// an email to a site's agent so they notice a new chat
export async function emailAgent(to: string, subject: string, text: string) {
  const key = env("RESEND_API_KEY"); if (!key || !to) return false;
  const dom = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ from: `Site chat <chat@${dom}>`, to: [to], subject, text }) }).catch(() => null);
  return !!r?.ok;
}
