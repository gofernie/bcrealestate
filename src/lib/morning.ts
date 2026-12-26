// morning-text v1: build each opted-in agent's "Do today" text and send it by Twilio.
// Mirrors the People page Do today panel in short form: tasks, deal dates, birthdays/anniversaries, unanswered enquiries, active buyers.
import { loadPeople, sbAdmin, todayStr } from "./crm";
import { PAID_SITES } from "./paidSites";
import { getWeekPost } from "./weekPost";

const env = (k: string) => String((import.meta.env as any)?.[k] || (globalThis as any).process?.env?.[k] || "").trim();
const first = (n: string) => String(n || "").split(/\s+/)[0] || n;
const names = (ps: any[], max = 3) => ps.slice(0, max).map((p) => p.name).join(", ") + (ps.length > max ? ` +${ps.length - max}` : "");
const digits = (v: any) => String(v || "").replace(/\D/g, "").slice(-10);

export async function buildMorning(siteId: string, domain: string, save = true) {
  const sb = sbAdmin(), today = todayStr(), mmdd = today.slice(5);
  const { people } = await loadPeople(siteId);
  const byKey = new Map(); for (const p of people as any[]) for (const k of p.keys) byKey.set(k, p);
  const lines: string[] = [];

  // Tasks due today or overdue
  const { data: tasks } = await sb.from("crm_tasks").select("person_key, title, due_on").eq("site_id", siteId).is("done_at", null).lte("due_on", today);
  const tk = (tasks || []).map((t: any) => ({ ...t, p: byKey.get(t.person_key) })).filter((t: any) => t.p);
  if (tk.length) {
    const over = tk.filter((t: any) => t.due_on < today).length;
    lines.push(`✅ ${tk.length} task${tk.length > 1 ? "s" : ""}${over ? ` (${over} overdue)` : ""}: ` + tk.slice(0, 3).map((t: any) => `${first(t.p.name)} – ${t.title}`).join("; ") + (tk.length > 3 ? ` +${tk.length - 3}` : ""));
  }

  // Deal dates today
  const { data: deals } = await sb.from("crm_deals").select("person_key, address, subjects_on, completion_on, possession_on").eq("site_id", siteId).eq("status", "active");
  for (const d of deals || []) {
    const p = byKey.get(d.person_key); if (!p) continue;
    const where = d.address ? ` (${d.address})` : "";
    if (d.subjects_on === today) lines.push(`📋 Subject removal today: ${p.name}${where}`);
    if (d.completion_on === today) lines.push(`✍️ Completion today: ${p.name}${where}`);
    if (d.possession_on === today) lines.push(`🔑 Possession today: ${p.name}${where}`);
  }

  // Birthdays today; home anniversaries on the 1st of the purchase month
  const live = (people as any[]).filter((p) => p.stage !== "notnow");
  const bdays = live.filter((p) => String(p.birthday || "").slice(5, 10) === mmdd);
  const sbdays = live.filter((p) => String(p.spouseBirthday || "").slice(5, 10) === mmdd);
  if (bdays.length) lines.push(`🎂 Birthday: ${names(bdays)}`);
  if (sbdays.length) lines.push(`🎂 Partner birthday: ${sbdays.slice(0, 3).map((p) => `${p.spouseName || "partner"} (${first(p.name)})`).join(", ")}`);
  if (today.slice(8) === "01") {
    const ann = live.filter((p) => p.boughtMonth && String(p.boughtMonth).slice(5, 7) === today.slice(5, 7) && Number(today.slice(0, 4)) > Number(String(p.boughtMonth).slice(0, 4)));
    if (ann.length) lines.push(`🏠 Home anniversaries this month: ${names(ann)}`);
  }

  // Enquiries in the last 30 days with no contact since
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data: leads } = await sb.from("intent_leads").select("created_at, email, phone").eq("site_id", siteId).gte("created_at", since).order("created_at", { ascending: false }).limit(500);
  const waiting = live.filter((p) => (leads || []).some((l: any) => {
    const hit = (l.email && p.emails.some((e: string) => e.toLowerCase() === String(l.email).toLowerCase())) || (digits(l.phone).length >= 7 && p.phones.some((ph: string) => digits(ph) === digits(l.phone)));
    return hit && (Date.parse(l.created_at) || 0) > (p.lastAgentTouch || 0);
  }));
  if (waiting.length) lines.push(`💬 Waiting on a reply: ${names(waiting)}`);

  // Buyers active in the last 24h since you last reached out
  const day = Date.now() - 864e5;
  const hot = live.filter((p) => !["closed", "past"].includes(p.stage) && p.lastActivity > day && p.lastActivity > (p.lastAgentTouch || 0) && (p.counts.loves + p.counts.likes + p.counts.enquiries) > 0 && !waiting.includes(p))
    .sort((a, b) => b.recentLoves - a.recentLoves || b.lastActivity - a.lastActivity);
  if (hot.length) lines.push(`🔥 Active overnight: ${names(hot)}`);

  // week-post-v1: Mondays also carry this week's post. "[label] url" at the end of a line becomes a link in the email.
  if (new Date(today + "T12:00:00Z").getUTCDay() === 1) {
    const job = await getWeekPost(siteId, { save }).catch((e: any) => { console.error("week-post:", e?.message || e); return null; });
    if (job && job.status === "open") lines.push(`📣 This week: ${job.title}. ${job.why} [${job.action}] https://${domain}${job.href}`);
  }

  if (!lines.length) return "";
  const nice = new Date(today + "T12:00").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  return [`Good morning · ${nice}`, ...lines, `https://${domain}/admin/people`].join("\n");
}

export async function sendSms(to: string, body: string) {
  const sid = env("TWILIO_ACCOUNT_SID"), token = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_FROM_NUMBER");
  if (!sid || !token || !from) throw new Error("Twilio settings missing");
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 1500) }),
  });
  if (!r.ok) throw new Error(`Twilio ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

const isMail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !/@demo\.bc\.realestate$/i.test(v);
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// morning-email-v1: the same list by email (Resend) instead of a text
export async function sendMorningEmail(to: string, text: string) {
  const key = env("RESEND_API_KEY"); if (!key) throw new Error("RESEND_API_KEY is not set");
  const dom = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
  const all = text.split("\n"), hello = all[0], link = all[all.length - 1], lines = all.slice(1, -1);
  const foot = "Don't want this email? Reply and I'll turn it off.";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px 20px;color:#14201c;font-size:16px;line-height:1.5"><h2 style="margin:0 0 14px;font-size:21px">${esc(hello)}</h2>${lines.map((l) => { const m = l.match(/^(.*) \[([^\]]+)\] (https:\/\/\S+)$/); return `<p style="margin:0;padding:11px 0;border-top:1px solid #e3e7e5">${m ? `${esc(m[1])}<br><a href="${esc(m[3])}" style="color:#14201c;font-weight:700">${esc(m[2])}</a>` : esc(l)}</p>`; }).join("")}<p style="margin:20px 0 0"><a href="${esc(link)}" style="display:inline-block;padding:12px 18px;border-radius:7px;background:#14201c;color:#fff;font-weight:700;text-decoration:none">Open your list</a></p><p style="margin:26px 0 0;color:#7b8681;font-size:12px">${foot}</p></div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: `Locus Homes <today@${dom}>`, to: [to], reply_to: "chris@crump.ca", subject: `Do today: ${hello.split("\u00b7").pop()!.trim()}`, text: `${text}\n\n${foot}`, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// Who gets it: paid agents (src/lib/paidSites.ts) and any site with sites.morning_text_to set.
// morning_text_to: an email = send there; a phone = opted in, goes to the agent's email (a text only if they have no email); "off" = never.
export async function runMorning(opts: { dry?: boolean; siteId?: string; testDomain?: string; testTo?: string } = {}) {
  const sb = sbAdmin();
  let q = sb.from("sites").select("id, domain, agent_id, morning_text_to").limit(1000);
  if (opts.siteId) q = q.eq("id", opts.siteId);
  const { data: rows, error } = await q;
  if (error) throw error;
  const host = (s: any) => String(s.domain || "").replace(/^www\./, "").toLowerCase();
  const pref = (s: any) => String(s.morning_text_to || "").trim();
  const sites = opts.testDomain ? (rows || []).filter((s: any) => host(s) === opts.testDomain) : (rows || []).filter((s: any) => pref(s).toLowerCase() !== "off" && (pref(s) || PAID_SITES.has(host(s))));
  const ids = [...new Set(sites.map((s: any) => s.agent_id).filter(Boolean))];
  const { data: agents } = ids.length ? await sb.from("agents").select("id, email").in("id", ids) : { data: [] as any[] };
  const mailOf = new Map((agents || []).map((a: any) => [a.id, String(a.email || "").trim()]));
  const log: any[] = [];
  for (const s of sites) {
    const p = pref(s), agentMail = String(mailOf.get(s.agent_id) || "");
    const phone = /^\+?\d{10,15}$/.test(p.replace(/[\s()-]/g, "")) ? p : "";
    const to = opts.testDomain ? String(opts.testTo || "") : isMail(p) ? p : isMail(agentMail) ? agentMail : phone;
    if (!to) { log.push({ site: s.domain, skipped: "no real email on this agent's login" }); continue; }
    try {
      let text = await buildMorning(s.id, s.domain || "bc.realestate", !opts.dry && !opts.testDomain);
      if (!text && opts.testDomain) text = `Good morning \u00b7 test\nNothing on your list today. On a real day with nothing to do, no email is sent.\nhttps://${s.domain}/admin/people`;
      if (!text) { log.push({ site: s.domain, to, skipped: "nothing today" }); continue; }
      if (!opts.dry) await (to.includes("@") ? sendMorningEmail(to, text) : sendSms(to, text));
      log.push({ site: s.domain, to, sent: !opts.dry, text });
    } catch (e: any) { log.push({ site: s.domain, error: e?.message || String(e) }); }
  }
  return log;
}
