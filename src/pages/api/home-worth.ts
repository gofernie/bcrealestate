// home-worth-v1: public "What's my home worth?" (no AI). GET suggest / lookup, POST estimate; POST with email = full report + lead.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { sendSms } from "../../lib/morning";
import { suggestAddresses, valueSince } from "../../lib/cma";
import { lookupHome, estimateHome, UPDATES, RATINGS } from "../../lib/homeWorth";
import { POST as saveLead } from "./intent-lead";

export const prerender = false;

// Sold prices of individual comps are only shown in the emailed report (registered user), not on the open page.
// Flip to true only if your board's VOW rules allow sold prices to anonymous visitors.
const SHOW_COMP_PRICES = false;

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const n = (v: any) => { const x = Number(String(v ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(x) && x > 0 ? x : undefined; };
const cityOf = (v: any) => String(v || "nanaimo").toLowerCase().replace(/[^a-z -]/g, "").trim() || "nanaimo";
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
const money = (v: any) => "$" + Math.round(Number(v) || 0).toLocaleString("en-CA");
const sb = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// Light per-IP limit (each estimate runs a full CMA)
const HITS = new Map<string, number[]>();
function limited(req: Request, max: number) {
  const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "x").split(",")[0].trim();
  const now = Date.now(), arr = (HITS.get(ip) || []).filter((t) => now - t < 3600_000);
  arr.push(now); HITS.set(ip, arr);
  return arr.length > max;
}
const hostOf = (req: Request) => String(req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim().toLowerCase().replace(/^www\./, "").split(":")[0];

async function siteAndAgent(req: Request, city: string) {
  const s = sb(), host = hostOf(req);
  const { data: rows } = await s.from("sites").select("id, domain, city, agent_id, site_name").or(`domain.eq.${host},city.eq.${city},city.eq.${city.replace(/-/g, " ")}`);
  const norm = (d: any) => String(d || "").toLowerCase().replace(/^www\./, "");
  const list = rows || [];
  // home-worth-funnel v3: bc.realestate has one site row per city, so match the city there too (localhost = bc.realestate)
  const cityOk = (r: any) => String(r.city || "").toLowerCase().replace(/ /g, "-") === city;
  const h2 = /^(localhost|127\.0\.0\.1)$/.test(host) ? "bc.realestate" : host;
  const site: any = list.find((r: any) => norm(r.domain) === h2 && cityOk(r)) || list.find((r: any) => norm(r.domain) === h2 && h2 !== "bc.realestate") || list.find((r: any) => norm(r.domain) === "bc.realestate" && cityOk(r)) || list.find((r: any) => norm(r.domain) === "bc.realestate") || null;
  let agentName = "", agentEmail = "", brokerage = "";
  if (site?.agent_id) {
    const { data: a } = await s.from("agents").select("name, email, brokerage").eq("id", site.agent_id).maybeSingle();
    agentName = String(a?.name || "").trim(); agentEmail = String(a?.email || "").trim(); brokerage = String((a as any)?.brokerage || "").trim();
  }
  return { siteId: site?.id || null, agent: { agentName: agentName || String(site?.site_name || "") || "Chris Crump", agentEmail, siteName: String(site?.site_name || ""), brokerage } };
}

// home-worth-funnel v1: every attempt is saved (partial lead) and updated as they go; hwId comes back to the browser
const STAGES = ["address", "details", "estimate", "report"];
const UUIDRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function saveHw(req: Request, origin: string, city: string, hwId: any, patch: Record<string, any>) {
  try {
    const s = sb(), now = new Date().toISOString();
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (UUIDRE.test(String(hwId || ""))) {
      const { data: cur } = await s.from("home_worth_leads").select("stage").eq("id", hwId).maybeSingle();
      if (cur && clean.stage && STAGES.indexOf(String(cur.stage)) > STAGES.indexOf(String(clean.stage))) delete clean.stage; // never step back (e.g. re-estimating after the report)
      const { data } = await s.from("home_worth_leads").update({ ...clean, updated_at: now }).eq("id", hwId).select("id").maybeSingle();
      if (data?.id) return data.id as string;
    }
    // home-worth-funnel v2: same visitor + same street again (reload, different match) = same row, not a new one
    const sid = String(clean.session_id || "");
    const st = String(clean.address || "").split(",")[0].trim();
    if (sid || st) {
      let dq = s.from("home_worth_leads").select("id, stage").eq("city", city).gte("created_at", new Date(Date.now() - 86400000).toISOString()).order("created_at", { ascending: false }).limit(1);
      dq = sid ? dq.eq("session_id", sid) : dq.is("email", null).ilike("address", st.replace(/[%_]/g, "") + "%");
      const { data: prev } = await dq.maybeSingle();
      if (prev?.id) {
        if (clean.stage && STAGES.indexOf(String(prev.stage)) > STAGES.indexOf(String(clean.stage))) delete clean.stage;
        await s.from("home_worth_leads").update({ ...clean, updated_at: now }).eq("id", prev.id);
        return prev.id as string;
      }
    }
    const { siteId } = await siteAndAgent(req, city);
    const { data, error } = await s.from("home_worth_leads").insert({ ...clean, city, site_id: siteId, origin, updated_at: now }).select("id").single();
    if (error) console.error("home-worth save", error.message);
    return (data?.id as string) || null;
  } catch (e) { console.error("home-worth save", e); return null; }
}

// home-worth-cellgate v1: before they leave a number, comps show the street only (no house number)
const maskAddr = (a: any) => { const st = String(a || "").split(",")[0].trim(); const m = st.match(/^#?[\w-]*\d[\w-]*\s+(.+)$/); return m ? "\u2022\u2022\u2022\u2022 " + m[1] : st; };
const pubComp = (c: any, masked = false) => ({
  address: masked ? maskAddr(c.address) : String(c.address || "").split(",")[0], area: c.area || null, soldMonth: String(c.soldDate || "").slice(0, 7),
  beds: c.beds || null, baths: c.baths || null, sqft: c.sqft || null, year: c.year || null, distKm: c.distKm ?? null,
  ...(SHOW_COMP_PRICES ? { soldPrice: c.soldPrice } : {}),
});

export const GET: APIRoute = async ({ url, request }) => {
  const p = url.searchParams, city = cityOf(p.get("city"));
  try {
    if (p.get("suggest") != null) return json({ items: (await suggestAddresses(city, String(p.get("suggest") || ""))).map((x: any) => ({ address: x.address, mls: x.byAddress ? null : x.mls, mlsNo: x.mls || null, area: x.area, city: x.city || null, status: x.status || null })) });
    if (limited(request, 60)) return json({ error: "Too many lookups, try again later." }, 429);
    if (p.get("address") || p.get("mls")) {
      const r: any = await lookupHome(city, { mls: p.get("mls") || "", address: p.get("address") || "" });
      let hwId: string | null = null;
      if (!r.matches?.length) { // home-worth-funnel v1: partial lead as soon as we know the address
        const h = r.home || {};
        hwId = await saveHw(request, url.origin, city, p.get("hw"), { stage: "address", session_id: String(p.get("sid") || "").slice(0, 80) || null, address: String(h.address || p.get("address") || "").slice(0, 160), mls: h.mls || p.get("mls") || null, family: h.family || null });
      }
      return json({ ...r, hwId, updates: UPDATES, ratings: RATINGS });
    }
    return json({ updates: UPDATES, ratings: RATINGS });
  } catch (e: any) { console.error("home-worth GET", e); return json({ error: "Lookup failed" }, 500); }
};

export const POST: APIRoute = async ({ request, url }) => {
  const b: any = await request.json().catch(() => ({}));
  const city = cityOf(b.city);
  const email = String(b.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email doesn't look right." }, 400);
  // home-worth-cellgate v1: a cell number alone is enough to get the refined number (texted personally); email is asked for after
  const phoneRaw = String(b.phone || "").trim().slice(0, 30), phoneDigits = phoneRaw.replace(/\D/g, "");
  if (phoneRaw && (phoneDigits.length < 10 || phoneDigits.length > 11)) return json({ error: "badPhone", message: "That number doesn't look right. Include the area code." }, 400);
  const lead = !!(email || phoneRaw);
  if (limited(request, lead ? 10 : 20)) return json({ error: "Too many estimates, try again later." }, 429);
  if (b.followup) return followup(request, url, city, b, email);
  const q = { mls: String(b.mls || "").replace(/[^A-Za-z0-9]/g, ""), address: String(b.address || "").slice(0, 160) };
  if (!q.mls && !q.address) return json({ error: "Enter your address." }, 400);
  const edits = { type: b.type ? String(b.type) : undefined, sqft: n(b.sqft), beds: n(b.beds), baths: n(b.baths), year: n(b.year) };
  const ans = { boughtYear: n(b.boughtYear) || null, updates: Array.isArray(b.updates) ? b.updates.map(String).slice(0, 12) : [], rating: String(b.rating || ""), feel: b.feel == null || b.feel === "" ? null : Number(b.feel), notes: String(b.notes || "").slice(0, 600) };
  try {
    const r: any = await estimateHome(city, q, edits, ans, { raw: !lead }); // home-worth-v2
    if (r.error === "needSqft") return json({ error: "needSqft", message: "What's the finished square footage?" }, 400);
    if (r.error && !lead) return json({ error: r.error, hwId: r.error === "fewComps" ? await saveHw(request, url.origin, city, b.hw, { stage: "details", home: { edits, answers: ans } }) : undefined, message: r.error === "fewComps" ? "There aren't enough recent sales close to your home for an instant number. Leave your email and I'll prepare one by hand." : r.error }, 400);

    const out = r.error ? null : { value: r.value, lo: r.lo, hi: r.hi, confidence: r.confidence, comps: r.top.map((c: any) => pubComp(c, !lead)),
      // home-worth-v3: active competition (public listing data, so prices are fine)
      actives: (() => { // home-worth-v5: similar-age homes first (within 25 yrs), topped up with the rest
        const all = (r.cma.actives || []).filter((x: any) => String(x.mls) !== String(r.subject?.mls || "")), y = Number(r.subject?.year) || 0;
        const near = y ? all.filter((x: any) => x.year && Math.abs(Number(x.year) - y) <= 25) : all;
        return near.concat(all.filter((x: any) => !near.includes(x))); })().slice(0, 3).map((x: any) => ({ mls: x.mls, address: String(x.address || "").split(",")[0], area: x.area || null, price: x.price, beds: x.beds || null, sqft: x.sqft || null, year: x.year || null, image: x.image || null })),
      condition: { pct: r.condition.pct, updates: r.condition.updates } };
    // home-worth-funnel v1: keep the partial lead current
    const hwBase = { lat: Number(r.subject?.lat) || undefined, lng: Number(r.subject?.lng) || undefined, family: r.subject?.family || undefined, home: { edits, answers: ans } };
    if (!lead) {
      const hwId = await saveHw(request, url.origin, city, b.hw, { ...hwBase, stage: out ? "estimate" : "details", estimate: out ? Math.round(out.value) : undefined, session_id: String(b.sid || "").slice(0, 80) || undefined, address: q.address || undefined, mls: q.mls || undefined });
      return json(out ? { ...out, value: undefined, hwId } : { error: r.error, hwId }); // home-worth-cellgate v1: range only until they leave a number
    }

    // Full report: save it, record the lead, email the seller the link
    const { siteId, agent } = await siteAndAgent(request, city);
    let reportUrl = "";
    if (out) {
      const s = r.subject, c = r.cma, core = c.confidence?.core || [0.94, 1.07];
      const data = {
        v: 4, pitch: false, homeWorth: true, city, mls: s.mls || null, address: s.address || q.address,
        likely: Math.round(r.compsPart / 1000) * 1000, lo: Math.round((r.compsPart * core[0]) / 1000) * 1000, hi: Math.round((r.compsPart * core[1]) / 1000) * 1000, core,
        ownSale: r.ownSale && r.ownSale.weight > 0 ? { price: r.ownSale.price, date: r.ownSale.date, adjusted: r.ownSale.adjustedNow, weight: r.ownSale.weight } : null,
        criteria: c.criteria || "", activeCount: c.activeCount || 0, confidence: c.confidence ? { level: c.confidence.level, reasons: (c.confidence.reasons || []).slice(0, 5) } : null,
        subject: { beds: s.beds, baths: s.baths, sqft: s.sqft, year: s.year, lot: s.lot, type: s.type || s.family, area: s.area },
        comps: (c.comps || []).slice(0, 10).map((x: any) => ({ mls: x.mls, image: x.image || null, address: x.address, area: x.area, soldDate: x.soldDate, soldPrice: x.soldPrice, sqft: x.sqft, beds: x.beds, baths: x.baths, year: x.year, lot: x.lot, distKm: x.distKm, adjusted: x.adjusted, weight: x.weight })),
        actives: (c.actives || []).slice(0, 12).map((a: any) => ({ mls: a.mls, image: a.image, address: a.address, area: a.area, price: a.price, sqft: a.sqft, beds: a.beds, year: a.year, listedAt: a.listedAt })),
        since: await (async () => { // home-worth-v5: purchase price moved by the sold-price index, shown for reference only
          const h: any = (s.history || [])[0], p0 = Number(h?.price) || Number(s.lastSold?.price) || 0, m0 = String(h?.date || s.lastSold?.date || "").slice(0, 7);
          if (!p0 || !/^\d{4}-\d{2}$/.test(m0)) return null;
          try { const v: any = await valueSince(city, s.family, m0, p0); return v && !v.error ? v : null; } catch { return null; }
        })(),
        sellerIntel: { updates: r.condition.updates, rating: r.condition.rating, notes: ans.notes || null, conditionPct: r.condition.pct, baseFrom: r.condition.baseFrom, value: r.value },
        agent, generatedAt: new Date().toISOString(),
      };
      const { data: ins, error } = await sb().from("cma_reports").insert({ site_id: siteId, mls: s.mls || null, person_key: null, data }).select("id").single();
      if (error) console.error("home-worth report save", error.message);
      if (ins?.id) reportUrl = `${url.origin}/report/${ins.id}`;
    }

    const name = String(b.name || "").trim().slice(0, 80), phone = phoneRaw;
    const nbUpdates = b.nbUpdates === true || b.nbUpdates === "1"; // home-worth-funnel v1: explicit opt-in only (CASL)
    await saveHw(request, url.origin, city, b.hw, { ...hwBase, stage: "report", name: name || null, email: email ? email.toLowerCase() : null, phone: phone || null, address: q.address || undefined, mls: q.mls || r.subject?.mls || undefined,
      estimate: out ? Math.round(out.value) : undefined, last_estimate: out ? Math.round(out.value) : undefined, updates_opt_in: nbUpdates, updates_active: nbUpdates ? true : undefined, session_id: String(b.sid || "").slice(0, 80) || undefined });
    // home-worth-review v1: one tap from the lead alert opens the agent CMA on this home and runs the photo read
    const reviewMls = String(q.mls || r.subject?.mls || (r.subject?.history || [])[0]?.mls || "").replace(/[^A-Za-z0-9]/g, "");
    const reviewUrl = reviewMls ? `${url.origin}/admin/cma?city=${encodeURIComponent(city)}&mls=${encodeURIComponent(reviewMls)}` : "";
    const message = [
      !email && phone ? `Got the automated estimate by text at ${phone}; follow up personally (send DORTS before giving your own opinion of value)` : "",
      out ? `Home value estimate: ${money(out.value)} (range ${money(out.lo)} - ${money(out.hi)})` : "Asked for a home value; not enough comps for an instant number. Prepare one by hand.",
      "TO DO: check the last-sale photos/description against their updates and get back to them",
      ans.updates.length ? `Updates since buying: ${r.condition?.updates?.join(", ") || ans.updates.join(", ")}` : "No updates ticked",
      r.condition?.rating ? `Seller says: ${r.condition.rating}` : "",
      ans.notes ? `Seller notes: ${ans.notes}` : "",
      nbUpdates ? "Opted in to monthly neighbourhood updates (For Sale / Sold near them)" : "",
      out ? `Condition used: ${r.condition.pct > 0 ? "+" : ""}${r.condition.pct}% (last sale read from ${r.condition.baseFrom})` : "",
      reportUrl ? `Report: ${reportUrl}` : "",
      reviewUrl ? `Review the old listing photos (runs the photo read): ${reviewUrl}` : "",
    ].filter(Boolean).join("\n");
    try {
      const fwd = new Headers({ "content-type": "application/json" });
      for (const h of ["host", "x-forwarded-host"]) { const v = request.headers.get(h); if (v) fwd.set(h, v); }
      await saveLead({ request: new Request(new URL("/api/intent-lead", url.origin), { method: "POST", headers: fwd, body: JSON.stringify({ site_id: siteId, city, slug: "home-worth", name, email, phone, source: "home_worth", address: q.address, mls_number: q.mls, message, alert_link: reviewUrl || undefined }) }) } as any);
    } catch (e) { console.error("home-worth lead", e); }

    const streetName = String(q.address || r.subject?.address || "your home").split(",")[0];
    const lists = out ? listsFrom(r.cma) : { comps: [], actives: [] };
    if (email) await sendSellerEmail(agent, email, streetName, out, reportUrl, ans.updates.length > 0, lists);
    // home-worth-sellertext v1: "Text me my number" — the refined number goes straight to their cell
    if (phone && !email) { // home-worth-email-v1: a text only for someone still on the old form
      const to = e164(phone), first = name.split(/\s+/)[0] || "there", who = agent.agentName || "your REALTOR";
      const body = out
        ? `Hi ${first}, it's ${who}. Calculator estimate for ${streetName}: ${money(out.value)} (similar homes ${money(out.lo)}-${money(out.hi)}).\n\nPLEASE NOTE: this is numbers only. No one has reviewed your home, its photos or its condition, so it can be well off. It's not an appraisal or my opinion of value, so don't rely on it. An in-person review is the only way to an accurate value, and I'm happy to do one.${reportUrl ? `\n\nFull report: ${reportUrl}` : ""}\n\nReply STOP to opt out.`
        : `Hi ${first}, it's ${who}. There aren't enough recent sales near ${streetName} for an instant number, so I'll put one together by hand and text you. Reply STOP to opt out.`;
      if (to) { try { await sendSms(to, body); } catch (e) { console.error("home-worth seller sms", e); } }
    }
    const reportId = reportUrl ? reportUrl.split("/").pop() : null;
    return json({ ok: true, sent: !!email, reportId }); // home-worth-cellgate v1: the refined number goes out by text/email, not back to the page
  } catch (e: any) {
    console.error("home-worth POST", e);
    return json({ error: "Estimate failed", message: "Something went wrong working that out. Try again in a minute." }, 500);
  }
};

// home-worth-cellgate v1: seller report email (used for an email given up front, or added after the cell step)
const e164 = (raw: string) => { const d = String(raw || "").replace(/\D/g, ""); return d.length === 10 ? "+1" + d : d.length === 11 && d.startsWith("1") ? "+" + d : ""; };
// home-worth-sellertext v1: top comps (with sold prices, they're registered now) and actives for the email
function listsFrom(c: any) {
  const comps = (c?.comps || []).slice(0, 3).map((x: any) => ({ address: String(x.address || "").split(",")[0], soldPrice: x.soldPrice, soldDate: x.soldDate, beds: x.beds, sqft: x.sqft, year: x.year, distKm: x.distKm }));
  const actives = (c?.actives || []).slice(0, 3).map((x: any) => ({ address: String(x.address || "").split(",")[0], price: x.price, beds: x.beds, sqft: x.sqft, year: x.year, image: x.image }));
  return { comps, actives };
}
function listHtml(title: string, rows: string[]) {
  return rows.length ? `<p style="margin:22px 0 8px;font-weight:700">${title}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows.join("")}</table>` : "";
}
function rowHtml(main: string, sub: string, img?: string) {
  return `<tr><td style="padding:10px 0;border-top:1px solid #e6ebea;vertical-align:top">${img ? `<img src="${esc(img)}" width="72" height="54" alt="" style="float:left;width:72px;height:54px;object-fit:cover;border-radius:4px;margin-right:12px" />` : ""}<div style="font-weight:700">${main}</div><div style="color:#6b7676;font-size:13px">${esc(sub)}</div></td></tr>`;
}
async function sendSellerEmail(agent: any, email: string, street: string, out: { value: number; lo: number; hi: number } | null, reportUrl: string, hadUpdates: boolean, lists: { comps: any[]; actives: any[] } = { comps: [], actives: [] }) {
  const key = import.meta.env.RESEND_API_KEY;
  if (!key) return;
  const from = import.meta.env.LEAD_EMAIL_FROM || "Locus Leads <onboarding@resend.dev>";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px 20px;color:#1f2a2a;line-height:1.55">
    <p style="margin:0 0 6px;color:#6b7676;font-size:12px;text-transform:uppercase;letter-spacing:.08em">Automated home value estimate</p>
    <h2 style="margin:0 0 14px">${esc(street)}</h2>
    ${out ? `<p style="margin:0 0 4px;color:#6b7676;font-size:14px">${hadUpdates ? "Automated estimate, with the updates you told us about" : "Automated estimate from recent sales"}</p><p style="font-size:30px;font-weight:800;margin:0;color:#2f6f73">${money(out.value)}</p><p style="margin:2px 0 6px;color:#6b7676">Most similar homes sold between ${money(out.lo)} and ${money(out.hi)}</p><p style="margin:8px 0 18px;padding:10px 12px;border:1px solid #e3c27a;border-left:4px solid #c58a00;background:#fff8e6;color:#3d2f0a;font-size:14px;line-height:1.45"><b>Numbers only, not a review of your home.</b> This was calculated by computer from recent sales and your answers. No one has looked at your home, its photos or its condition, so it can be well off. It is not an appraisal or a REALTOR&reg;'s opinion of value. <b>An independent, in-person review is the only way to get an accurate value.</b></p>` : `<p>There weren't enough recent sales close to your home for an instant number, so I'll put one together by hand and send it over.</p>`}
    ${reportUrl ? `<p><a href="${reportUrl}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#2f6f73;color:#fff;text-decoration:none;font-weight:700">See the full report \u2192</a></p><p style="font-size:13px;color:#6b7676">Every comparable sale, what it sold for, how it compares with your home, and what's for sale near you now.</p>` : ""}
    ${listHtml("Recent sales it's based on", lists.comps.map((c: any) => rowHtml(`${esc(c.address)}${c.soldPrice ? " &middot; " + money(c.soldPrice) : ""}`, [c.soldDate ? "Sold " + new Date(String(c.soldDate).slice(0, 7) + "-15T12:00:00").toLocaleDateString("en-CA", { month: "long", year: "numeric" }) : "", c.beds ? c.beds + " bd" : "", c.sqft ? Math.round(Number(c.sqft)).toLocaleString("en-CA") + " sq ft" : "", c.year ? "built " + c.year : "", c.distKm != null ? Number(c.distKm).toFixed(1) + " km away" : ""].filter(Boolean).join(" · "))))}
    ${listHtml("For sale near you now", lists.actives.map((a: any) => rowHtml(`${esc(a.address)}${a.price ? " &middot; " + money(a.price) : ""}`, [a.beds ? a.beds + " bd" : "", a.sqft ? Math.round(Number(a.sqft)).toLocaleString("en-CA") + " sq ft" : "", a.year ? "built " + a.year : ""].filter(Boolean).join(" · "), a.image)))}
    <p style="font-size:13px;color:#4b5555;margin-top:22px;padding:10px 12px;background:#f4f6f6;border-radius:6px"><b>Please read:</b> this is a by-the-numbers estimate calculated by computer from recent MLS&reg; sales and what you told us. No one has seen your home or reviewed its photos or condition. It is not an appraisal or a REALTOR&reg;'s opinion of value, and it shouldn't be relied on to buy, sell, borrow, insure or make any other decision. An independent, in-person review is the only way to get an accurate value. Just reply and I'll set up a time to see the home.</p>
    <p style="margin-top:18px">${esc(agent.agentName)}${agent.brokerage ? `<br><span style="color:#6b7676">${esc(agent.brokerage)}</span>` : ""}</p></div>`;
  try {
    await new Resend(key).emails.send({ from, to: [email], ...(agent.agentEmail ? { replyTo: agent.agentEmail } : {}), subject: out ? `Your automated home value estimate: ${money(out.value)}` : `Your home value report for ${street}`, html,
      text: `${street}\n${out ? `Estimate: ${money(out.value)} (range ${money(out.lo)} - ${money(out.hi)})\n` : ""}${reportUrl ? `Full report: ${reportUrl}\n` : ""}\n${agent.agentName}` });
  } catch (e) { console.error("home-worth email", e); }
}

// home-worth-cellgate v1: they already left a cell; now they add an email for the full report (and maybe monthly updates)
async function followup(request: Request, url: URL, city: string, b: any, email: string) {
  if (!email) return json({ error: "Add your email so I can send it." }, 400);
  if (!UUIDRE.test(String(b.hw || ""))) return json({ error: "Start again with your address." }, 400);
  const reportId = UUIDRE.test(String(b.reportId || "")) ? String(b.reportId) : null;
  const { siteId, agent } = await siteAndAgent(request, city);
  let out: any = null, street = String(b.address || "your home").split(",")[0], reportUrl = "", reportLists: any = { comps: [], actives: [] };
  if (reportId) {
    const { data: rep } = await sb().from("cma_reports").select("id, data").eq("id", reportId).maybeSingle();
    const d: any = rep?.data;
    if (d?.homeWorth) {
      reportUrl = `${url.origin}/report/${rep!.id}`;
      street = String(d.address || street).split(",")[0];
      const v = Number(d.sellerIntel?.value) || Number(d.likely) || 0;
      if (v) out = { value: v, lo: Number(d.lo) || v, hi: Number(d.hi) || v };
      reportLists = listsFrom(d);
    }
  }
  const nbUpdates = b.nbUpdates === true || b.nbUpdates === "1"; // explicit opt-in only (CASL)
  await saveHw(request, url.origin, city, b.hw, { stage: "report", email: email.toLowerCase(), updates_opt_in: nbUpdates, updates_active: nbUpdates ? true : undefined });
  try {
    const fwd = new Headers({ "content-type": "application/json" });
    for (const h of ["host", "x-forwarded-host"]) { const v = request.headers.get(h); if (v) fwd.set(h, v); }
    const message = ["Added their email for the full home value report", nbUpdates ? "Opted in to monthly neighbourhood updates (For Sale / Sold near them)" : "", reportUrl ? `Report: ${reportUrl}` : ""].filter(Boolean).join("\n");
    await saveLead({ request: new Request(new URL("/api/intent-lead", url.origin), { method: "POST", headers: fwd, body: JSON.stringify({ site_id: siteId, city, slug: "home-worth", name: String(b.name || "").trim().slice(0, 80), email, phone: String(b.phone || "").trim().slice(0, 30), source: "home_worth", address: b.address, message }) }) } as any);
  } catch (e) { console.error("home-worth followup lead", e); }
  await sendSellerEmail(agent, email, street, out, reportUrl, false, reportLists);
  return json({ ok: true, sent: true });
}
