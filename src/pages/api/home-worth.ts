// home-worth-v1: public "What's my home worth?" (no AI). GET suggest / lookup, POST estimate; POST with email = full report + lead.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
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

const pubComp = (c: any) => ({
  address: String(c.address || "").split(",")[0], area: c.area || null, soldMonth: String(c.soldDate || "").slice(0, 7),
  beds: c.beds || null, baths: c.baths || null, sqft: c.sqft || null, year: c.year || null, distKm: c.distKm ?? null,
  ...(SHOW_COMP_PRICES ? { soldPrice: c.soldPrice } : {}),
});

export const GET: APIRoute = async ({ url, request }) => {
  const p = url.searchParams, city = cityOf(p.get("city"));
  try {
    if (p.get("suggest") != null) return json({ items: (await suggestAddresses(city, String(p.get("suggest") || ""))).map((x: any) => ({ address: x.address, mls: x.byAddress ? null : x.mls, area: x.area })) });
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
  if (limited(request, email ? 10 : 20)) return json({ error: "Too many estimates, try again later." }, 429);
  const q = { mls: String(b.mls || "").replace(/[^A-Za-z0-9]/g, ""), address: String(b.address || "").slice(0, 160) };
  if (!q.mls && !q.address) return json({ error: "Enter your address." }, 400);
  const edits = { type: b.type ? String(b.type) : undefined, sqft: n(b.sqft), beds: n(b.beds), baths: n(b.baths), year: n(b.year) };
  const ans = { boughtYear: n(b.boughtYear) || null, updates: Array.isArray(b.updates) ? b.updates.map(String).slice(0, 12) : [], rating: String(b.rating || ""), feel: b.feel == null || b.feel === "" ? null : Number(b.feel), notes: String(b.notes || "").slice(0, 600) };
  try {
    const r: any = await estimateHome(city, q, edits, ans, { raw: !email }); // home-worth-v2
    if (r.error === "needSqft") return json({ error: "needSqft", message: "What's the finished square footage?" }, 400);
    if (r.error && !email) return json({ error: r.error, hwId: r.error === "fewComps" ? await saveHw(request, url.origin, city, b.hw, { stage: "details", home: { edits, answers: ans } }) : undefined, message: r.error === "fewComps" ? "There aren't enough recent sales close to your home for an instant number. Leave your email and we'll prepare one by hand." : r.error }, 400);

    const out = r.error ? null : { value: r.value, lo: r.lo, hi: r.hi, confidence: r.confidence, comps: r.top.map(pubComp),
      // home-worth-v3: active competition (public listing data, so prices are fine)
      actives: (() => { // home-worth-v5: similar-age homes first (within 25 yrs), topped up with the rest
        const all = (r.cma.actives || []).filter((x: any) => String(x.mls) !== String(r.subject?.mls || "")), y = Number(r.subject?.year) || 0;
        const near = y ? all.filter((x: any) => x.year && Math.abs(Number(x.year) - y) <= 25) : all;
        return near.concat(all.filter((x: any) => !near.includes(x))); })().slice(0, 3).map((x: any) => ({ mls: x.mls, address: String(x.address || "").split(",")[0], area: x.area || null, price: x.price, beds: x.beds || null, sqft: x.sqft || null, year: x.year || null, image: x.image || null })),
      condition: { pct: r.condition.pct, updates: r.condition.updates } };
    // home-worth-funnel v1: keep the partial lead current
    const hwBase = { lat: Number(r.subject?.lat) || undefined, lng: Number(r.subject?.lng) || undefined, family: r.subject?.family || undefined, home: { edits, answers: ans } };
    if (!email) {
      const hwId = await saveHw(request, url.origin, city, b.hw, { ...hwBase, stage: out ? "estimate" : "details", estimate: out ? Math.round(out.value) : undefined, session_id: String(b.sid || "").slice(0, 80) || undefined, address: q.address || undefined, mls: q.mls || undefined });
      return json(out ? { ...out, hwId } : { error: r.error, hwId });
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

    const name = String(b.name || "").trim().slice(0, 80), phone = String(b.phone || "").trim().slice(0, 30);
    const nbUpdates = b.nbUpdates === true || b.nbUpdates === "1"; // home-worth-funnel v1: explicit opt-in only (CASL)
    await saveHw(request, url.origin, city, b.hw, { ...hwBase, stage: "report", name: name || null, email: email.toLowerCase(), phone: phone || null, address: q.address || undefined, mls: q.mls || r.subject?.mls || undefined,
      estimate: out ? Math.round(out.value) : undefined, last_estimate: out ? Math.round(out.value) : undefined, updates_opt_in: nbUpdates, updates_active: nbUpdates ? true : undefined, session_id: String(b.sid || "").slice(0, 80) || undefined });
    const message = [
      out ? `Home value estimate: ${money(out.value)} (range ${money(out.lo)} - ${money(out.hi)})` : "Asked for a home value; not enough comps for an instant number. Prepare one by hand.",
      "TO DO: check the last-sale photos/description against their updates and get back to them",
      ans.updates.length ? `Updates since buying: ${r.condition?.updates?.join(", ") || ans.updates.join(", ")}` : "No updates ticked",
      r.condition?.rating ? `Seller says: ${r.condition.rating}` : "",
      ans.notes ? `Seller notes: ${ans.notes}` : "",
      nbUpdates ? "Opted in to monthly neighbourhood updates (For Sale / Sold near them)" : "",
      out ? `Condition used: ${r.condition.pct > 0 ? "+" : ""}${r.condition.pct}% (last sale read from ${r.condition.baseFrom})` : "",
      reportUrl ? `Report: ${reportUrl}` : "",
    ].filter(Boolean).join("\n");
    try {
      const fwd = new Headers({ "content-type": "application/json" });
      for (const h of ["host", "x-forwarded-host"]) { const v = request.headers.get(h); if (v) fwd.set(h, v); }
      await saveLead({ request: new Request(new URL("/api/intent-lead", url.origin), { method: "POST", headers: fwd, body: JSON.stringify({ site_id: siteId, city, slug: "home-worth", name, email, phone, source: "home_worth", address: q.address, mls_number: q.mls, message }) }) } as any);
    } catch (e) { console.error("home-worth lead", e); }

    const key = import.meta.env.RESEND_API_KEY;
    if (key) {
      const from = import.meta.env.LEAD_EMAIL_FROM || "Locus Leads <onboarding@resend.dev>";
      const street = String(q.address || r.subject?.address || "your home").split(",")[0];
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px 20px;color:#1f2a2a;line-height:1.55">
        <p style="margin:0 0 6px;color:#6b7676;font-size:12px;text-transform:uppercase;letter-spacing:.08em">Home value report</p>
        <h2 style="margin:0 0 14px">${esc(street)}</h2>
        ${out ? `<p style="margin:0 0 4px;color:#6b7676;font-size:14px">${ans.updates.length ? "With the updates you told me about" : "Based on recent sales"}</p><p style="font-size:30px;font-weight:800;margin:0;color:#2f6f73">${money(out.value)}</p><p style="margin:2px 0 18px;color:#6b7676">Most similar homes sold between ${money(out.lo)} and ${money(out.hi)}</p>` : `<p>There weren't enough recent sales close to your home for an instant number, so I'll put one together by hand and send it over.</p>`}
        ${reportUrl ? `<p><a href="${reportUrl}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#2f6f73;color:#fff;text-decoration:none;font-weight:700">See the full report →</a></p><p style="font-size:13px;color:#6b7676">Every comparable sale, what it sold for, how it compares with your home, and what's for sale near you now.</p>` : ""}
        <p>I'll also go through your home's previous listing history (the photos and description from when it last sold) against what you've updated since, and let you know if that changes the number.</p>
        <p style="font-size:13px;color:#6b7676;margin-top:22px">An estimate from recent sales and what you told me, not an appraisal. Just reply if you'd like me to walk through it in person.</p>
        <p style="margin-top:18px">${esc(agent.agentName)}${agent.brokerage ? `<br><span style="color:#6b7676">${esc(agent.brokerage)}</span>` : ""}</p></div>`;
      try {
        await new Resend(key).emails.send({ from, to: [email], ...(agent.agentEmail ? { replyTo: agent.agentEmail } : {}), subject: out ? `Your home value: ${money(out.value)}` : `Your home value report for ${street}`, html,
          text: `${street}\n${out ? `Estimate: ${money(out.value)} (range ${money(out.lo)} - ${money(out.hi)})\n` : ""}${reportUrl ? `Full report: ${reportUrl}\n` : ""}\n${agent.agentName}` });
      } catch (e) { console.error("home-worth email", e); }
    }
    return json({ ok: true, sent: true, ...(out || {}) });
  } catch (e: any) {
    console.error("home-worth POST", e);
    return json({ error: "Estimate failed", message: "Something went wrong working that out. Try again in a minute." }, 500);
  }
};
