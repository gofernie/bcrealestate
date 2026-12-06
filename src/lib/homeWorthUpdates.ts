// home-worth-funnel v1: neighbourhood update emails for "What's my home worth" leads who opted in.
// Every FREQ_DAYS: their refreshed estimate, new listings near them, and recent sales near them (same type of home).
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { estimateHome } from "./homeWorth";
import { soldNear, familyOf, imgUrl, type Family } from "./cma";
import { unsubUrl, replyTo } from "./unsub";

export const FREQ_DAYS = 30;          // how often each person gets one
const MAX_PER_RUN = 40;               // each one runs a full estimate
const NEAR_KM = 1.5, WIDE_KM = 3;     // widen when it's quiet (small towns, rural)
const SOLD_LOOKBACK_DAYS = 75;        // sold data lands late (nightly + monthly Matrix), already-sent ones are skipped

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const sb = () => createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
const money = (v: any) => "$" + Math.round(Number(v) || 0).toLocaleString("en-CA");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000);
const street = (a: any) => String(a || "").split(",")[0].trim().replace(/\b([A-Z])([A-Z]{2,})\b/g, (_m, f, r) => f + r.toLowerCase()); // SUNVIEW Road -> Sunview Road
const sqft = (v: any) => Math.round(Number(v)).toLocaleString("en-CA") + " sq ft";
function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const sameFam = (a: Family, b: Family) => a === b || (a === "condo" && b === "townhouse") || (a === "townhouse" && b === "condo");

async function newListingsNear(lead: any, fam: Family, sinceIso: string, maxKm: number) {
  const dLat = maxKm / 111, dLng = maxKm / (111 * Math.cos((lead.lat * Math.PI) / 180));
  const { data } = await sb().from("listing_rows")
    .select("mls_number, address, price, beds, baths, sqft, year_built, image_url, normalized_type, listed_at, lat, lng")
    .eq("status", "A").gte("listed_at", sinceIso)
    .gte("lat", lead.lat - dLat).lte("lat", lead.lat + dLat).gte("lng", lead.lng - dLng).lte("lng", lead.lng + dLng)
    .limit(200);
  const seen = new Set<string>();
  return (data || [])
    .filter((r: any) => r.mls_number && String(r.mls_number) !== String(lead.mls || "") && sameFam(familyOf(r.normalized_type), fam))
    .map((r: any) => ({ ...r, distKm: kmBetween(lead.lat, lead.lng, Number(r.lat), Number(r.lng)) }))
    .filter((r: any) => r.distKm <= maxKm && !seen.has(r.mls_number) && seen.add(r.mls_number))
    .sort((a: any, b: any) => a.distKm - b.distKm);
}

async function agentFor(siteId: string | null) {
  const s = sb();
  let agentName = "", agentEmail = "", brokerage = "", siteName = "";
  if (siteId) {
    const { data: site } = await s.from("sites").select("agent_id, site_name").eq("id", siteId).maybeSingle();
    siteName = String(site?.site_name || "");
    if (site?.agent_id) {
      const { data: a } = await s.from("agents").select("name, email, brokerage").eq("id", site.agent_id).maybeSingle();
      agentName = String(a?.name || "").trim(); agentEmail = String(a?.email || "").trim(); brokerage = String((a as any)?.brokerage || "").trim();
    }
  }
  return { agentName: agentName || siteName || "Chris Crump", agentEmail, brokerage };
}

function card(href: string, img: string | null, title: string, sub: string) {
  return `<tr><td style="padding:0 0 10px"><a href="${href}" style="display:block;text-decoration:none;color:#1f2a2a;border:1px solid #e3e7e6;border-radius:10px;padding:10px">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    ${img ? `<td width="96" style="padding-right:12px;vertical-align:top"><img src="${esc(img)}" width="96" height="68" alt="" style="display:block;width:96px;height:68px;object-fit:cover;border-radius:6px"></td>` : ""}
    <td style="vertical-align:top;font-size:14px"><b>${title}</b><br><span style="color:#6b7676;font-size:13px">${sub}</span></td></tr></table></a></td></tr>`;
}

export async function buildUpdate(lead: any) {
  const fam = familyOf(lead.family || "house");
  const since = lead.last_update_at ? new Date(lead.last_update_at) : new Date(lead.created_at);
  const sentSet = new Set<string>(lead.sent_mls || []);
  let km = NEAR_KM;
  let listings = (await newListingsNear(lead, fam, since.toISOString(), km)).filter((r: any) => !sentSet.has(String(r.mls_number)));
  let solds = (await soldNear(lead.city, fam, lead.lat, lead.lng, iso(daysAgo(SOLD_LOOKBACK_DAYS)), km)).filter((c: any) => c.mls && !sentSet.has(String(c.mls)));
  if (listings.length + solds.length < 2) {
    km = WIDE_KM;
    listings = (await newListingsNear(lead, fam, since.toISOString(), km)).filter((r: any) => !sentSet.has(String(r.mls_number)));
    solds = (await soldNear(lead.city, fam, lead.lat, lead.lng, iso(daysAgo(SOLD_LOOKBACK_DAYS)), km)).filter((c: any) => c.mls && !sentSet.has(String(c.mls)));
  }
  listings = listings.slice(0, 5); solds = solds.slice(0, 5);

  let value: number | null = null;
  try {
    const h = lead.home || {};
    const r: any = await estimateHome(lead.city, { mls: lead.mls || "", address: lead.address || "" }, h.edits || {}, h.answers || {}, { raw: !(h.answers && (h.answers.updates?.length || h.answers.feel != null)) });
    if (!r.error && r.value) value = Math.round(Number(r.value) / 1000) * 1000;
  } catch (e) { console.error("home-worth update estimate", lead.id, e); }

  return { fam, km, listings, solds, value };
}

export function updateEmail(lead: any, u: Awaited<ReturnType<typeof buildUpdate>>, agent: { agentName: string; brokerage: string }, unsub: string) {
  const origin = lead.origin || "https://bc.realestate";
  const st = street(lead.address) || "your home";
  const prev = Number(lead.last_estimate) || Number(lead.estimate) || 0;
  const diff = u.value && prev ? u.value - prev : 0;
  const famLabel: Record<string, string> = { house: "homes", condo: "condos", townhouse: "townhomes", mobile: "mobile homes", multi: "homes" };
  const what = famLabel[u.fam] || "homes";
  const area = u.km <= NEAR_KM ? "near you" : `within ${u.km} km`;
  const valueBlock = u.value ? `<p style="margin:0 0 4px;color:#6b7676;font-size:14px">Your home's estimate this month</p>
    <p style="font-size:28px;font-weight:800;margin:0;color:#2f6f73">${money(u.value)}</p>
    <p style="margin:2px 0 20px;color:#6b7676;font-size:14px">${diff ? `${diff > 0 ? "Up" : "Down"} ${money(Math.abs(diff))} since last time` : "About the same as last time"}</p>` : "";
  const lst = u.listings.map((r: any) => card(`${origin}/${encodeURIComponent(lead.city)}/listing/${encodeURIComponent(r.mls_number)}`, imgUrl(r.image_url, "small"),
    `${esc(street(r.address))} · ${money(r.price)}`, esc([r.beds ? r.beds + " bd" : "", r.baths ? r.baths + " ba" : "", r.sqft ? sqft(r.sqft) : "", r.year_built ? "built " + r.year_built : "", (Math.round(r.distKm * 10) / 10) + " km away"].filter(Boolean).join(" · ")))).join("");
  const sld = u.solds.map((c: any) => card(`${origin}/${encodeURIComponent(lead.city)}`, c.image || null,
    `${esc(street(c.address) || "A " + (c.area || "nearby") + " home")} · sold ${money(c.soldPrice)}`, esc([new Date(c.soldDate + "T12:00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" }), c.beds ? c.beds + " bd" : "", c.sqft ? sqft(c.sqft) : "", c.year ? "built " + c.year : "", (Math.round(c.distKm * 10) / 10) + " km away"].filter(Boolean).join(" · ")))).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px 20px;color:#1f2a2a;line-height:1.5">
    <p style="margin:0 0 6px;color:#6b7676;font-size:12px;text-transform:uppercase;letter-spacing:.08em">Neighbourhood update</p>
    <h2 style="margin:0 0 16px">${esc(st)}</h2>
    ${valueBlock}
    ${lst ? `<p style="margin:0 0 8px;font-weight:700">New ${what} for sale ${area}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lst}</table>` : ""}
    ${sld ? `<p style="margin:14px 0 8px;font-weight:700">Recently sold ${area}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sld}</table>` : ""}
    ${!lst && !sld ? `<p>A quiet month near you: no new ${what} listed or sold close by.</p>` : ""}
    <p style="margin-top:18px">Curious what these mean for your place? Just reply and I'll walk you through it.</p>
    <p style="margin-top:18px">${esc(agent.agentName)}${agent.brokerage ? `<br><span style="color:#6b7676">${esc(agent.brokerage)}</span>` : ""}</p>
    <p style="font-size:12px;color:#8a9393;margin-top:26px">You're getting this because you asked for neighbourhood updates when you checked your home's value. Estimates come from recent sales and aren't an appraisal. <a href="${unsub}" style="color:#8a9393">Unsubscribe</a></p></div>`;
  const subject = u.value ? `${st}: ${money(u.value)} this month${u.listings.length ? `, ${u.listings.length} new nearby` : ""}` : `What's happening near ${st}`;
  const text = `${st}\n${u.value ? `Estimate this month: ${money(u.value)}\n` : ""}${u.listings.length ? `${u.listings.length} new ${what} for sale ${area}\n` : ""}${u.solds.length ? `${u.solds.length} recently sold ${area}\n` : ""}\n${agent.agentName}\nUnsubscribe: ${unsub}`;
  return { html, text, subject };
}

/** Daily run (called by the schedule). dry = report only. id + force = send one now (testing). */
export async function runHomeWorthUpdates(opts: { dry?: boolean; id?: string; email?: string; force?: boolean } = {}) {
  const s = sb(), log: any[] = [];
  let q = s.from("home_worth_leads").select("*").eq("updates_opt_in", true).eq("updates_active", true).not("email", "is", null).not("lat", "is", null).not("site_id", "is", null);
  if (opts.id) q = q.eq("id", opts.id);
  if (opts.email) q = q.eq("email", opts.email.trim().toLowerCase());
  const { data: rows, error } = await q.order("last_update_at", { ascending: true, nullsFirst: true }).limit(500);
  if (error) throw new Error(error.message);
  const due = (rows || []).filter((r: any) => opts.force || Date.now() - new Date(r.last_update_at || r.created_at).getTime() >= FREQ_DAYS * 86400000).slice(0, MAX_PER_RUN);
  const key = env("RESEND_API_KEY"), from = env("LEAD_EMAIL_FROM") || "Locus Leads <onboarding@resend.dev>";
  const resend = key ? new Resend(key) : null;

  for (const lead of due) {
    const pkey = "e:" + String(lead.email).trim().toLowerCase();
    try {
      const { data: person } = await s.from("crm_people").select("email_optout").eq("site_id", lead.site_id).eq("person_key", pkey).maybeSingle();
      if (person?.email_optout) { if (!opts.dry) await s.from("home_worth_leads").update({ updates_active: false, updated_at: new Date().toISOString() }).eq("id", lead.id); log.push({ id: lead.id, skipped: "unsubscribed" }); continue; }
      const u = await buildUpdate(lead);
      const now = new Date().toISOString();
      if (!u.value && !u.listings.length && !u.solds.length) { if (!opts.dry) await s.from("home_worth_leads").update({ last_update_at: now, updated_at: now }).eq("id", lead.id); log.push({ id: lead.id, skipped: "nothing to say" }); continue; }
      const agent = await agentFor(lead.site_id);
      const mail = updateEmail(lead, u, agent, unsubUrl(lead.origin || "", lead.site_id, pkey));
      if (opts.dry || !resend) { log.push({ id: lead.id, dry: true, to: lead.email, subject: mail.subject, listings: u.listings.length, solds: u.solds.length, value: u.value, km: u.km }); continue; }
      await resend.emails.send({ from, to: [lead.email], replyTo: replyTo(lead.site_id, agent.agentEmail), subject: mail.subject, html: mail.html, text: mail.text });
      const sentIds = [...u.listings.map((r: any) => String(r.mls_number)), ...u.solds.map((c: any) => String(c.mls))];
      await s.from("home_worth_leads").update({ last_update_at: now, updated_at: now, last_estimate: u.value || lead.last_estimate, updates_sent: (lead.updates_sent || 0) + 1, sent_mls: [...(lead.sent_mls || []), ...sentIds].slice(-300) }).eq("id", lead.id);
      await s.from("crm_notes").insert({ site_id: lead.site_id, person_key: pkey, body: `Neighbourhood update sent: ${mail.subject}`, kind: "system", created_by: "" });
      log.push({ id: lead.id, sent: true, to: lead.email, subject: mail.subject });
    } catch (e: any) {
      console.error("home-worth update", lead.id, e);
      log.push({ id: lead.id, error: e?.message || String(e) });
    }
  }
  return log;
}
