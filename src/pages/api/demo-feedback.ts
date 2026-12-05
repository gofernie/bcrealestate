// demo-feedback-v1: receives the Feedback button on agent demo subdomains; saves it and emails Chris.
// Recipient: DEMO_FEEDBACK_TO, else DEFAULT_AGENT_EMAIL, AGENT_EMAIL or CRON_REPORT_EMAIL (whichever is set).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
export const prerender = false;

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const esc = (s: string) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const KINDS: Record<string, string> = { question: "Question", idea: "Idea", broken: "Something's broken" };

export const POST: APIRoute = async ({ request, url }) => {
  const host = url.hostname.replace(/\.localhost$/, ".bc.realestate").replace(/^www\./, "").toLowerCase();
  if (!/^[a-z0-9-]+\.bc\.realestate$/.test(host)) return json({ error: "Not available here" }, 404);
  const b: any = await request.json().catch(() => ({}));
  const message = String(b.message || "").trim().slice(0, 4000);
  if (!message) return json({ error: "Add a message first." }, 400);
  const kind = KINDS[b.kind] ? String(b.kind) : "question";
  const page = String(b.page || "/").slice(0, 500);
  const title = String(b.title || "").slice(0, 300);
  const replyEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email || "").trim()) ? String(b.email).trim().slice(0, 200) : "";
  const ua = (request.headers.get("user-agent") || "").slice(0, 300);

  const sb = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: row, error } = await sb.from("demo_feedback").insert({ host, page, page_title: title, kind, message, reply_email: replyEmail || null, user_agent: ua }).select("id").single();
  if (error) console.error("demo-feedback insert", error.message);

  const rkey = env("RESEND_API_KEY");
  const to = env("DEMO_FEEDBACK_TO") || env("DEFAULT_AGENT_EMAIL") || env("AGENT_EMAIL") || env("CRON_REPORT_EMAIL");
  let emailed = false;
  if (rkey && to) {
    const senderDomain = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
    const agentSlug = host.split(".")[0];
    const link = `https://${host}${page}`;
    const subject = `Demo feedback (${KINDS[kind]}): ${agentSlug}`;
    const text = `${KINDS[kind]} from ${host}\nPage: ${link}${title ? ` (${title})` : ""}\n${replyEmail ? `Reply to: ${replyEmail}\n` : ""}\n${message}`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1a1a1a;max-width:560px"><p style="margin:0 0 8px"><b>${esc(KINDS[kind])}</b> from <b>${esc(host)}</b></p><p style="margin:0 0 8px;font-size:13px;color:#555">Page: <a href="${esc(link)}">${esc(page)}</a>${title ? ` (${esc(title)})` : ""}${replyEmail ? `<br>Reply to: ${esc(replyEmail)}` : ""}</p><div style="white-space:pre-wrap;border-left:3px solid #1f4d3a;padding-left:12px">${esc(message)}</div></div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${rkey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: `Locus demo feedback <feedback@${senderDomain}>`, to: [to], subject, text, html, ...(replyEmail ? { reply_to: replyEmail } : {}) }),
    }).catch(() => null);
    emailed = !!r?.ok;
    if (!emailed) console.error("demo-feedback email", r?.status, await r?.text().catch(() => ""));
    if (emailed && row?.id) await sb.from("demo_feedback").update({ emailed: true }).eq("id", row.id);
  }
  if (error && !emailed) return json({ error: "Couldn't send. Try again." }, 500);
  return json({ ok: true });
};
