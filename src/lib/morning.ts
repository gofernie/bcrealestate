// morning-text v1: build each opted-in agent's "Do today" text and send it by Twilio.
// Mirrors the People page Do today panel in short form: tasks, deal dates, birthdays/anniversaries, unanswered enquiries, active buyers.
import { loadPeople, sbAdmin, todayStr } from "./crm";

const env = (k: string) => String((import.meta.env as any)?.[k] || (globalThis as any).process?.env?.[k] || "").trim();
const first = (n: string) => String(n || "").split(/\s+/)[0] || n;
const names = (ps: any[], max = 3) => ps.slice(0, max).map((p) => p.name).join(", ") + (ps.length > max ? ` +${ps.length - max}` : "");
const digits = (v: any) => String(v || "").replace(/\D/g, "").slice(-10);

export async function buildMorning(siteId: string, domain: string) {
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

  // Deal dates today (and overdue subject removals)
  const { data: deals } = await sb.from("crm_deals").select("person_key, address, subjects_on, completion_on, possession_on").eq("site_id", siteId).eq("status", "active");
  for (const d of deals || []) {
    const p = byKey.get(d.person_key); if (!p) continue;
    const where = d.address ? ` (${d.address})` : "";
    if (d.subjects_on && d.subjects_on <= today) lines.push(`📋 ${d.subjects_on < today ? "OVERDUE subject removal" : "Subject removal today"}: ${p.name}${where}`);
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

export async function runMorning(opts: { dry?: boolean; siteId?: string } = {}) {
  const sb = sbAdmin();
  let q = sb.from("sites").select("id, domain, morning_text_to").not("morning_text_to", "is", null);
  if (opts.siteId) q = q.eq("id", opts.siteId);
  const { data: sites, error } = await q;
  if (error) throw error;
  const log: any[] = [];
  for (const s of sites || []) {
    const to = String(s.morning_text_to || "").trim();
    if (!/^\+?\d{10,15}$/.test(to.replace(/[\s()-]/g, ""))) { log.push({ site: s.domain, skipped: "bad phone" }); continue; }
    try {
      const text = await buildMorning(s.id, s.domain || "bc.realestate");
      if (!text) { log.push({ site: s.domain, skipped: "nothing today" }); continue; }
      if (!opts.dry) await sendSms(to, text);
      log.push({ site: s.domain, sent: !opts.dry, text });
    } catch (e: any) { log.push({ site: s.domain, error: e?.message || String(e) }); }
  }
  return log;
}
