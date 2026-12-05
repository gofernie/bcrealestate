// demo-chat-v1: the agent's side of the live chat on their demo site. GET = Chris online? + this thread; POST = send a message.
import type { APIRoute } from "astro";
import { sbChat, chrisOnline, smsChris } from "../../lib/demoChat";
export const prerender = false;

const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const hostOf = (url: URL) => url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
const okHost = (h: string) => /^[a-z0-9-]+\.bc\.realestate$/.test(h);
const okVid = (v: any) => /^[a-z0-9]{8,40}$/i.test(String(v || ""));

async function thread(sb: any, host: string, v: string) {
  const { data } = await sb.from("demo_chat_messages").select("id, created_at, sender, body").eq("host", host).eq("visitor_id", v).order("id", { ascending: true }).limit(200);
  return data || [];
}

export const GET: APIRoute = async ({ url }) => {
  const host = hostOf(url), v = url.searchParams.get("v");
  if (!okHost(host)) return json({ online: false, messages: [] });
  const sb = sbChat();
  const online = await chrisOnline(sb).catch(() => false);
  return json({ online, messages: okVid(v) ? await thread(sb, host, String(v)).catch(() => []) : [] });
};

export const POST: APIRoute = async ({ request, url }) => {
  const host = hostOf(url);
  if (!okHost(host)) return json({ error: "Not available here" }, 404);
  const b: any = await request.json().catch(() => ({}));
  const v = String(b.v || ""), body = String(b.message || "").trim().slice(0, 2000);
  if (!okVid(v) || !body) return json({ error: "Type a message first." }, 400);
  const sb = sbChat();
  // text Chris on the first message of a conversation (nothing from this person in the last 10 minutes)
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("host", host).eq("visitor_id", v).eq("sender", "agent").gte("created_at", since);
  const { error } = await sb.from("demo_chat_messages").insert({ host, visitor_id: v, sender: "agent", body, page: String(b.page || "").slice(0, 300) || null });
  if (error) return json({ error: "Couldn't send. Try again." }, 500);
  if (!count) { try { await smsChris(`Chat from ${host.split(".")[0]}: ${body.slice(0, 300)}\nReply: https://bc.realestate/admin/chat`); } catch {} }
  return json({ ok: true, messages: await thread(sb, host, v) });
};
