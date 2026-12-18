// demo-chat-v1 / site-chat-v1: the visitor's side of the live chat (demo sites and every public site).
// GET = is someone online to answer + this visitor's thread; POST = send a message.
import type { APIRoute } from "astro";
import { sbChat, chatHost, chatSiteFor, siteOnline, smsChris, emailAgent } from "../../lib/demoChat";
import { pushTo, answererIds } from "../../lib/chatPush";
import { botReply } from "../../lib/siteBot";
export const prerender = false;

const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const okVid = (v: any) => /^[a-z0-9]{8,40}$/i.test(String(v || ""));

// site-chat-bot-v1: photos for the homes linked in the chat (shown as little thumbnails)
async function thumbsFor(sb: any, msgs: any[]) {
  const ids = Array.from(new Set(msgs.flatMap((m: any) => Array.from(String(m.body || "").matchAll(/\/listing\/([A-Za-z0-9]+)\)/g)).map((x: any) => x[1])))).slice(0, 60);
  if (!ids.length) return {};
  const { data } = await sb.from("listing_rows").select("mls_number, image_url, images").in("mls_number", ids);
  const out: Record<string, string> = {};
  for (const r of data || []) { const img = r.image_url || (Array.isArray(r.images) && r.images[0]) || ""; if (img) out[String(r.mls_number)] = String(img); }
  return out;
}

// chat-sticky-v1: once you've replied in a conversation, it stays live for 10 minutes even if your phone's
// chat page stops checking in (switching apps), so the visitor's button doesn't flip between live and the assistant
async function repliedRecently(sb: any, host: string, v: string) {
  if (!okVid(v)) return false;
  const { count } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("host", host).eq("visitor_id", v).eq("sender", "chris").gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  return !!count;
}

// bot-online-v1: has the agent replied in this conversation lately? Then the assistant stays out of it.
async function agentInThread(sb: any, host: string, v: string) {
  if (!okVid(v)) return false;
  const { count } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("host", host).eq("visitor_id", v).eq("sender", "chris").gte("created_at", new Date(Date.now() - 2 * 3600_000).toISOString());
  return !!count;
}

async function thread(sb: any, siteId: string, host: string, v: string) {
  const { data } = await sb.from("demo_chat_messages").select("id, created_at, sender, body, site_id, page").eq("host", host).eq("visitor_id", v).order("id", { ascending: true }).limit(200);
  return (data || []).filter((m: any) => !m.site_id || m.site_id === siteId).map(({ site_id, ...m }: any) => m);
}

export const GET: APIRoute = async ({ url, request }) => {
  const sb = sbChat();
  const site = await chatSiteFor(sb, chatHost(url, request.headers.get("referer"))).catch(() => null);
  if (!site) return json({ online: false, messages: [] });
  const v = url.searchParams.get("v");
  const online = (await siteOnline(sb, site).catch(() => false)) || (await repliedRecently(sb, site.host, String(v || "")).catch(() => false));
  let typing = false;
  if (okVid(v) && online) { try { const { data: tp } = await sb.from("chat_typing").select("until").eq("host", site.host).eq("visitor_id", String(v)).maybeSingle(); typing = !!(tp && new Date(tp.until).getTime() > Date.now()); } catch {} }
  const msgs = okVid(v) ? await thread(sb, site.id, site.host, String(v)).catch(() => []) : [];
  return json({ online, typing, name: site.name, botName: site.agentName, messages: msgs, thumbs: await thumbsFor(sb, msgs).catch(() => ({})) });
};

export const POST: APIRoute = async ({ request, url }) => {
  const sb = sbChat();
  const site = await chatSiteFor(sb, chatHost(url, request.headers.get("referer"))).catch(() => null);
  if (!site) return json({ error: "Not available here" }, 404);
  const b: any = await request.json().catch(() => ({}));
  const v = String(b.v || ""), body = String(b.message || "").trim().slice(0, 2000);
  if (!okVid(v) || !body) return json({ error: "Type a message first." }, 400);
  // ping whoever answers on the first message of a conversation (nothing from this visitor in the last 10 minutes)
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("site_id", site.id).eq("visitor_id", v).eq("sender", "agent").gte("created_at", since);
  const { error } = await sb.from("demo_chat_messages").insert({ site_id: site.id, host: site.host, visitor_id: v, sender: "agent", body, page: String(b.page || "").slice(0, 300) || null });
  if (error) return json({ error: "Couldn't send. Try again." }, 500);
  // site-chat-bot-v1: on public sites with nobody online, the assistant answers (and only a hand-off makes a lead)
  const realOnline = await siteOnline(sb, site).catch(() => false);
  const sticky = !realOnline && (await repliedRecently(sb, site.host, v).catch(() => false));
  const online = realOnline || sticky;
  // chat-push-v4: a notification for every visitor message (one per conversation, updated each time; quiet if the chat is
  // open on screen). Texts/emails below only go out when no device got it.
  const pwho = site.demo ? site.host.split(".")[0] + " (demo)" : "visitor on " + site.host;
  const pushed = await pushTo(sb, answererIds(site), { title: `Chat from ${pwho}` + (online ? "" : " (assistant answering)"), body, tag: site.host + "|" + v }).catch(() => 0);
  // you replied a minute ago but your chat page isn't open: text you each new message (at most once a minute)
  if (sticky) {
    const { count: recent } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("host", site.host).eq("visitor_id", v).eq("sender", "agent").gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if ((recent || 0) <= 1) {
      const who = site.demo ? site.host.split(".")[0] + " (demo)" : "visitor on " + site.host;
      try {
        if (!pushed) {
          if (site.chrisAnswers) await smsChris(`${who} replied: ${body.slice(0, 280)}\nhttps://bc.realestate/admin/chat`);
          else await emailAgent(site.agentEmail, `New chat message on ${site.host}`, `${body}\n\nReply: https://${site.host}/admin/chat`);
        }
      } catch {}
    }
  }
  // bot-online-v1: the assistant answers instantly even while you're online, until you reply in this conversation
  // (demo sites too, so agents see exactly how their own site would work; Feedback is their line to you)
  const botAnswers = !online || !(await agentInThread(sb, site.host, v).catch(() => true));
  if (botAnswers) { // site-chat-demo-v1: demo sites get the assistant too (as the agent's site would)
    // chat-away-text-v1: you're away: text you (your sites) or email the agent on the first message of a conversation
    if (!count) {
      const who = site.demo ? site.host.split(".")[0] + " (demo)" : "a visitor on " + site.host;
      try {
        if (!pushed) {
          if (site.chrisAnswers) await smsChris(`Chat (${online ? "the assistant answered, jump in anytime" : "you're away, the assistant is answering"}) from ${who}: ${body.slice(0, 280)}\nJump in: https://bc.realestate/admin/chat`);
          else await emailAgent(site.agentEmail, `New chat on ${site.host}`, `${body}\n\nThe assistant is answering. Jump in live: https://${site.host}/admin/chat`);
        }
      } catch {}
    }
    // bot-cap-v1: at most SITE_BOT_DAILY_CAP assistant replies per visitor per day (default 30), then a hand-off note
    const cap = Number((import.meta.env as any).SITE_BOT_DAILY_CAP || 30);
    const { count: botToday } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("host", site.host).eq("visitor_id", v).eq("sender", "bot").gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    if ((botToday || 0) >= cap) {
      const capText = `Thanks for all the questions! To keep going, leave your name and email or phone and ${site.agentName === "us" ? "we'll" : site.agentName + " will"} get back to you.`;
      const { data: lastBot } = await sb.from("demo_chat_messages").select("body").eq("host", site.host).eq("visitor_id", v).eq("sender", "bot").order("id", { ascending: false }).limit(1);
      if (lastBot?.[0]?.body !== capText) await sb.from("demo_chat_messages").insert({ site_id: site.id, host: site.host, visitor_id: v, sender: "bot", body: capText });
      const msgs = await thread(sb, site.id, site.host, v); return json({ ok: true, online, messages: msgs, thumbs: await thumbsFor(sb, msgs).catch(() => ({})) });
    }
    try {
      const hist = await thread(sb, site.id, site.host, v);
      const reply = await botReply(sb, { site: { ...site, name: site.agentName }, history: hist, page: String(b.page || ""), origin: url.origin, agentOnline: online });
      const text = reply || `Sorry, I can't answer that right now. Leave your name and email or phone and ${site.agentName === "us" ? "we'll" : site.agentName + " will"} get back to you.`;
      const { error: be } = await sb.from("demo_chat_messages").insert({ site_id: site.id, host: site.host, visitor_id: v, sender: "bot", body: text });
      if (be) { console.error("site bot save", be.message); const msgs = await thread(sb, site.id, site.host, v); return json({ ok: true, online, messages: [...msgs, { id: Date.now(), created_at: new Date().toISOString(), sender: "bot", body: text }] }); }
    } catch (e) { console.error("site bot", e); }
    { const msgs = await thread(sb, site.id, site.host, v); return json({ ok: true, online, messages: msgs, thumbs: await thumbsFor(sb, msgs).catch(() => ({})) }); }
  }
  if (!count) {
    const who = site.demo ? site.host.split(".")[0] : "a visitor on " + site.host;
    try {
      if (!pushed) {
        if (site.chrisAnswers) await smsChris(`Chat from ${who}: ${body.slice(0, 300)}\nReply: https://bc.realestate/admin/chat`);
        else await emailAgent(site.agentEmail, `New chat on ${site.host}`, `${body}\n\nReply live: https://${site.host}/admin/chat`);
      }
    } catch {}
  }
  return json({ ok: true, messages: await thread(sb, site.id, site.host, v) });
};
