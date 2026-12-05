// demo-chat-v1 / site-chat-v1: the answering side. poll = heartbeat (marks you online for your sites) + your sites' conversations; reply.
// Platform admin sees every chat; an agent sees their own sites' chats.
import type { APIRoute } from "astro";
import { sbChat } from "../../../lib/demoChat";
export const prerender = false;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, locals }) => {
  const access: any = (locals as any).adminAccess;
  if (!access?.userId) return json({ ok: false, error: "Sign in first." }, 401);
  const all = !!access.isPlatformAdmin, mine: string[] = all ? [] : (access.siteIds || []);
  if (!all && !mine.length) return json({ ok: true, threads: [] });
  const b: any = await request.json().catch(() => ({}));
  const sb = sbChat();
  if (b.action === "poll") {
    await sb.from("chat_presence").upsert({ user_id: access.userId, last_seen: new Date().toISOString(), away: !!b.away });
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    let q = sb.from("demo_chat_messages").select("id, created_at, site_id, host, visitor_id, sender, body, page").gte("created_at", since).order("id", { ascending: true }).limit(3000);
    if (!all) q = q.in("site_id", mine);
    const { data } = await q;
    const threads: Record<string, any> = {};
    for (const m of data || []) {
      const k = (m.site_id || m.host) + "|" + m.visitor_id;
      (threads[k] ||= { key: k, siteId: m.site_id || "", host: m.host, v: m.visitor_id, messages: [] }).messages.push(m);
    }
    const list = Object.values(threads).sort((a: any, z: any) => z.messages[z.messages.length - 1].id - a.messages[a.messages.length - 1].id);
    return json({ ok: true, threads: list });
  }
  if (b.action === "reply") {
    const v = String(b.v || ""), body = String(b.body || "").trim().slice(0, 2000), siteId = String(b.site_id || ""), host = String(b.host || "").toLowerCase();
    if (!/^[a-z0-9]{8,40}$/i.test(v) || !body || !host) return json({ ok: false, error: "Nothing to send." }, 400);
    if (!all && !mine.includes(siteId)) return json({ ok: false, error: "Not your site." }, 403);
    const { error } = await sb.from("demo_chat_messages").insert({ site_id: siteId || null, host, visitor_id: v, sender: "chris", body });
    return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === "offline") {
    await sb.from("chat_presence").upsert({ user_id: access.userId, last_seen: null, away: false });
    return json({ ok: true });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
