// demo-chat-v1: Chris's side. poll = heartbeat (marks him online) + recent conversations; reply; away on/off.
import type { APIRoute } from "astro";
import { sbChat } from "../../../lib/demoChat";
export const prerender = false;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, locals }) => {
  if (!(locals as any).adminAccess?.isPlatformAdmin) return json({ ok: false, error: "Platform admin only." }, 403);
  const b: any = await request.json().catch(() => ({}));
  const sb = sbChat();
  if (b.action === "poll") {
    await sb.from("demo_chat_presence").upsert({ id: 1, last_seen: new Date().toISOString(), away: !!b.away });
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    const { data } = await sb.from("demo_chat_messages").select("id, created_at, host, visitor_id, sender, body, page").gte("created_at", since).order("id", { ascending: true }).limit(2000);
    const threads: Record<string, any> = {};
    for (const m of data || []) {
      const k = m.host + "|" + m.visitor_id;
      (threads[k] ||= { key: k, host: m.host, v: m.visitor_id, messages: [] }).messages.push(m);
    }
    const list = Object.values(threads).sort((a: any, z: any) => z.messages[z.messages.length - 1].id - a.messages[a.messages.length - 1].id);
    return json({ ok: true, threads: list });
  }
  if (b.action === "reply") {
    const host = String(b.host || "").toLowerCase(), v = String(b.v || ""), body = String(b.body || "").trim().slice(0, 2000);
    if (!/^[a-z0-9-]+\.bc\.realestate$/.test(host) || !/^[a-z0-9]{8,40}$/i.test(v) || !body) return json({ ok: false, error: "Nothing to send." }, 400);
    const { error } = await sb.from("demo_chat_messages").insert({ host, visitor_id: v, sender: "chris", body });
    return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === "offline") {
    await sb.from("demo_chat_presence").upsert({ id: 1, last_seen: null, away: false });
    return json({ ok: true });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
