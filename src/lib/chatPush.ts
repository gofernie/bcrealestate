// chat-push-v1: phone/computer notifications for the Locus Chat app (Web Push). Subscriptions live in chat_push_subs.
// @ts-ignore (web-push ships no types)
import * as webpushNs from "web-push";
const webpush: any = (webpushNs as any).default || webpushNs; // works whether web-push loads as CommonJS or ESM
import { env } from "./demoChat";
import { PLATFORM_ADMIN_IDS } from "./guideAccess";
import type { ChatSite } from "./demoChat";

let ready: boolean | null = null;
function setup() {
  if (ready !== null) return ready;
  const pub = env("PUBLIC_VAPID_KEY"), priv = env("VAPID_PRIVATE_KEY");
  if (!pub || !priv) { console.error("chat push: VAPID keys missing"); return (ready = false); }
  webpush.setVapidDetails(env("VAPID_SUBJECT") || "https://bc.realestate", pub, priv);
  return (ready = true);
}

export const answererIds = (site: ChatSite) => (site.chrisAnswers ? Array.from(PLATFORM_ADMIN_IDS) : [site.agentId].filter(Boolean));

// returns how many devices it reached; drops subscriptions the browser has thrown away
export async function pushTo(sb: any, userIds: string[], msg: { title: string; body: string; url?: string; tag?: string }) {
  if (!userIds.length || !setup()) return 0;
  const { data } = await sb.from("chat_push_subs").select("endpoint, keys").in("user_id", userIds);
  let sent = 0;
  await Promise.all((data || []).map(async (s: any) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title: msg.title, body: msg.body.slice(0, 240), url: msg.url || "/admin/chat", tag: msg.tag || "chat" }), { TTL: 3600, urgency: "high" });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("chat_push_subs").delete().eq("endpoint", s.endpoint);
      else console.error("chat push failed", e?.statusCode, e?.body || e?.message);
    }
  }));
  return sent;
}
