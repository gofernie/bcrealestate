// demo-chat-v1 / site-chat-v1: the answering side. poll = heartbeat (marks you online for your sites) + your sites' conversations; reply.
// Platform admin sees every chat; an agent sees their own sites' chats.
import type { APIRoute } from "astro";
import { sbChat, chatSiteFor } from "../../../lib/demoChat";
import { botReply } from "../../../lib/siteBot";
export const prerender = false;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, locals, url }) => {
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
    try { await sb.from("chat_typing").delete().eq("host", host).eq("visitor_id", v); } catch {}
    return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
  }
  // site-chat-bot-v2: while you're live, let the assistant draft (or send) the answer to this conversation
  if (b.action === "bot") {
    const v = String(b.v || ""), siteId = String(b.site_id || ""), host = String(b.host || "").toLowerCase();
    if (!/^[a-z0-9]{8,40}$/i.test(v) || !host) return json({ ok: false, error: "Pick a conversation." }, 400);
    if (!all && !mine.includes(siteId)) return json({ ok: false, error: "Not your site." }, 403);
    const site = await chatSiteFor(sb, host); if (!site) return json({ ok: false, error: "Site not found." }, 404);
    const { data: hist } = await sb.from("demo_chat_messages").select("sender, body, page").eq("host", host).eq("visitor_id", v).order("id", { ascending: true }).limit(200);
    const page = String((hist || []).filter((m: any) => m.page).pop()?.page || "");
    const reply = await botReply(sb, { site: { ...site, name: site.agentName }, history: hist || [], page, origin: url.origin });
    if (!reply) return json({ ok: false, error: "The assistant couldn't answer that one." }, 502);
    if (b.mode === "send") {
      const { error } = await sb.from("demo_chat_messages").insert({ site_id: siteId || site.id, host, visitor_id: v, sender: "bot", body: reply });
      if (error) return json({ ok: false, error: error.message }, 500);
    }
    return json({ ok: true, reply: b.mode === "send" ? reply : reply.replace(/\n?⟦[^⟧]*⟧/g, "") });
  }
  // chat-typing-v1: you're typing in this conversation (the visitor sees bouncing dots for a few seconds)
  if (b.action === "typing") {
    const v = String(b.v || ""), siteId = String(b.site_id || ""), host = String(b.host || "").toLowerCase();
    if (!/^[a-z0-9]{8,40}$/i.test(v) || !host) return json({ ok: false }, 400);
    if (!all && !mine.includes(siteId)) return json({ ok: false }, 403);
    await sb.from("chat_typing").upsert({ host, visitor_id: v, until: new Date(Date.now() + (b.stop ? 0 : 6000)).toISOString() });
    return json({ ok: true });
  }
  if (b.action === "offline") {
    // chat-resume-v1: phones can deliver this beacon late (after they wake and check in again), so ignore it
    // if a heartbeat newer than the moment the page was hidden has already landed
    const at = Number(b.at) > 0 ? new Date(Number(b.at)).toISOString() : new Date().toISOString();
    await sb.from("chat_presence").update({ last_seen: null, away: false }).eq("user_id", access.userId).lt("last_seen", at);
    return json({ ok: true });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
