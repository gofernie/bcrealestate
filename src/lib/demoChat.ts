// demo-chat-v1: shared bits for the live chat on demo sites (visitor API, admin API).
import { createClient } from "@supabase/supabase-js";

export const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
export const sbChat = () => createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
export const ONLINE_MS = 150_000; // /admin/chat heartbeats every 4s (background tabs can slow to once a minute)

export async function chrisOnline(sb: any): Promise<boolean> {
  const { data } = await sb.from("demo_chat_presence").select("last_seen, away").eq("id", 1).maybeSingle();
  return !!(data && !data.away && data.last_seen && Date.now() - new Date(data.last_seen).getTime() < ONLINE_MS);
}

// a text to Chris's phone so he notices a new chat (Twilio, same account as the news SMS)
export async function smsChris(body: string) {
  const sid = env("TWILIO_ACCOUNT_SID"), token = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_FROM_NUMBER") || env("NEWS_SMS_FROM"), to = env("NEWS_ADMIN_PHONE");
  if (!sid || !token || !from || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 600) }),
  }).catch(() => null);
  return !!r?.ok;
}
