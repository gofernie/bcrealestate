// demo-chat-v1 / site-chat-v1: the visitor's side of the live chat (demo sites and every public site).
// GET = is someone online to answer + this visitor's thread; POST = send a message.
import type { APIRoute } from "astro";
import { sbChat, chatHost, chatSiteFor, siteOnline, smsChris, emailAgent } from "../../lib/demoChat";
export const prerender = false;

const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const okVid = (v: any) => /^[a-z0-9]{8,40}$/i.test(String(v || ""));

async function thread(sb: any, siteId: string, host: string, v: string) {
  const { data } = await sb.from("demo_chat_messages").select("id, created_at, sender, body, site_id").eq("host", host).eq("visitor_id", v).order("id", { ascending: true }).limit(200);
  return (data || []).filter((m: any) => !m.site_id || m.site_id === siteId).map(({ site_id, ...m }: any) => m);
}

export const GET: APIRoute = async ({ url }) => {
  const sb = sbChat();
  const site = await chatSiteFor(sb, chatHost(url)).catch(() => null);
  if (!site) return json({ online: false, messages: [] });
  const v = url.searchParams.get("v");
  const online = await siteOnline(sb, site).catch(() => false);
  return json({ online, name: site.name, messages: okVid(v) ? await thread(sb, site.id, site.host, String(v)).catch(() => []) : [] });
};

export const POST: APIRoute = async ({ request, url }) => {
  const sb = sbChat();
  const site = await chatSiteFor(sb, chatHost(url)).catch(() => null);
  if (!site) return json({ error: "Not available here" }, 404);
  const b: any = await request.json().catch(() => ({}));
  const v = String(b.v || ""), body = String(b.message || "").trim().slice(0, 2000);
  if (!okVid(v) || !body) return json({ error: "Type a message first." }, 400);
  // ping whoever answers on the first message of a conversation (nothing from this visitor in the last 10 minutes)
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await sb.from("demo_chat_messages").select("id", { count: "exact", head: true }).eq("site_id", site.id).eq("visitor_id", v).eq("sender", "agent").gte("created_at", since);
  const { error } = await sb.from("demo_chat_messages").insert({ site_id: site.id, host: site.host, visitor_id: v, sender: "agent", body, page: String(b.page || "").slice(0, 300) || null });
  if (error) return json({ error: "Couldn't send. Try again." }, 500);
  if (!count) {
    const who = site.demo ? site.host.split(".")[0] : "a visitor on " + site.host;
    try {
      if (site.chrisAnswers) await smsChris(`Chat from ${who}: ${body.slice(0, 300)}\nReply: https://bc.realestate/admin/chat`);
      else await emailAgent(site.agentEmail, `New chat on ${site.host}`, `${body}\n\nReply live: https://${site.host}/admin/chat`);
    } catch {}
  }
  return json({ ok: true, messages: await thread(sb, site.id, site.host, v) });
};
