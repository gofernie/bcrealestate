// pitch-v1: one-stop agent pitch. prepare = value the listing and list comps; build = report + photo read + CRM demo link + drafted email; send = email it.
// Platform admin only (/admin/api/* also needs a login via middleware).
import type { APIRoute } from "astro";
import { findSubject, runCma, summarize, blindCma } from "../../../lib/cma";
import { readCondition } from "../../../lib/cmaVision";
import { sbAdmin, keysFor, normEmailX } from "../../../lib/crm";
import { signCrmDemo } from "../../../lib/crmDemo";
import { renderSiteEmail, plainSiteEmail } from "../../../lib/pitchSiteEmail";
import sharp from "sharp";
import { signDemoShot } from "../../../lib/demoShot";
import { CITY_FETCH_GROUPS } from "../../../lib/listings/refreshListingMarket";
export const prerender = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const money = (v: number) => "$" + Math.round(v).toLocaleString("en-CA");
const k = (v: number) => "$" + Math.round(v / 1000) + "K";
const r1k = (v: number) => Math.round(v / 1000) * 1000;
const short = (a: string) => String(a || "").split(",")[0].trim();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// pitch-same-maths-v1: mirror of liveWeights() + trimmedMean() on /admin/cma
function capTrim(comps: any[]) {
  const on = comps.filter((c) => Number(c.adjusted) > 0);
  if (!on.length) return null;
  const w: Record<string, number> = {}; let tot = 0;
  on.forEach((c) => { w[String(c.mls)] = Math.max(Number(c.weight) || 0, 0.1); tot += w[String(c.mls)]; });
  on.forEach((c) => { w[String(c.mls)] = w[String(c.mls)] / (tot || 1); });
  if (on.length >= 3) for (let it = 0; it < 10; it++) {
    const over = on.filter((c) => w[String(c.mls)] > 0.35 + 1e-9); if (!over.length) break;
    let extra = 0; over.forEach((c) => { extra += w[String(c.mls)] - 0.35; w[String(c.mls)] = 0.35; });
    const rest = on.filter((c) => w[String(c.mls)] < 0.35 - 1e-9); let rs = 0; rest.forEach((c) => { rs += w[String(c.mls)]; });
    if (!rs) break; rest.forEach((c) => { w[String(c.mls)] += extra * (w[String(c.mls)] / rs); });
  }
  const s = on.map((c) => ({ v: Number(c.adjusted), w: w[String(c.mls)] })).sort((a, b) => a.v - b.v);
  const t2 = s.reduce((t, x) => t + x.w, 0), lo = 0.1 * t2, hi = 0.9 * t2; let acc = 0, sum = 0, ws = 0;
  for (const x of s) { const a = acc, b = acc + x.w; acc = b; const keep = Math.max(0, Math.min(b, hi) - Math.max(a, lo)); sum += x.v * keep; ws += keep; }
  let likely = ws ? sum / ws : 0;
  if (!likely) { acc = 0; for (const x of s) { acc += x.w; if (acc / t2 >= 0.5) { likely = x.v; break; } } }
  return { likely, w };
}

async function siteInfo(sb: any, siteId: string) {
  const { data: site } = await sb.from("sites").select("id, site_name, domain, city, primary_city, agent_id").eq("id", siteId).maybeSingle();
  if (!site) return null;
  let agent: any = null;
  if (site.agent_id) { const { data } = await sb.from("agents").select("name, email, brokerage").eq("id", site.agent_id).maybeSingle(); agent = data; }
  const city = String(site.primary_city || site.city || "nanaimo").toLowerCase().trim().replace(/\s+/g, "-");
  return { site, agent, city, domain: String(site.domain || "").replace(/^www\./, "") };
}

// pitch-market-city-v1: a town without its own market (Qualicum North, Errington, Lantzville...) is valued in the market
// it belongs to (Parksville, Nanaimo), same as the CMA page and the sold index; otherwise it gets a thin, widened comp search
async function marketOf(sb: any, c: string) {
  // pitch-market-city-v2: the town groups win first (a stray index row for "qualicum-north" kept it in its own thin market)
  if (c === "lantzville") return "nanaimo";
  const name = c.replace(/-/g, " ");
  if (CITY_FETCH_GROUPS[name] || CITY_FETCH_GROUPS[c]) return c; // already a market of its own (parksville, duncan...)
  for (const [key, towns] of Object.entries(CITY_FETCH_GROUPS)) {
    if ((towns as string[]).some((t) => { const tl = t.toLowerCase(); return tl === name || tl.replace(/\//g, " ").split(/\s+/).join("-") === c; })) return key.replace(/\s+/g, "-");
  }
  return c;
}

// pitch-city-v1: value a listing in its OWN city (a Duncan agent's Nanaimo listing uses Nanaimo sales)
async function listingCity(sb: any, mls: string, fallback: string) {
  const slug = (v: any) => String(v || "").toLowerCase().trim().replace(/\s+/g, "-");
  try {
    const { data: lr } = await sb.from("listing_rows").select("normalized_city, city").eq("mls_number", mls).limit(1);
    const c = slug(lr?.[0]?.normalized_city || lr?.[0]?.city);
    if (c) return await marketOf(sb, c);
    const { data: sl } = await sb.from("sold_listings").select("city").eq("mls_number", mls).limit(1);
    const c2 = slug(sl?.[0]?.city);
    if (c2) return await marketOf(sb, c2);
  } catch {}
  return fallback;
}

// demo-shot-v1: screenshot their demo home page (down to their "Meet your local guide" card) and save it to Supabase.
// Uses Microlink's free screenshot API; the signed ?__shot= token gets it past the demo password. Null if anything fails.
async function grabDemoShot(sb: any, siteId: string, domain: string): Promise<string | null> {
  try {
    const target = `https://${domain}/?__shot=${encodeURIComponent(signDemoShot(domain))}`;
    const q = new URLSearchParams({ url: target, screenshot: "true", meta: "false", type: "jpeg", "viewport.width": "1200", "viewport.height": "1110", "viewport.deviceScaleFactor": "1", waitForTimeout: "3000", force: "true" });
    const mk = env("MICROLINK_API_KEY");
    const r = await fetch(`https://${mk ? "pro" : "api"}.microlink.io/?${q}`, { headers: mk ? { "x-api-key": mk } : {}, signal: AbortSignal.timeout(45000) });
    const j: any = await r.json().catch(() => null);
    const shotUrl = j?.data?.screenshot?.url;
    if (!r.ok || !shotUrl) { console.error("demo shot", r.status, j?.message || j?.code); return null; }
    const img = Buffer.from(await (await fetch(shotUrl, { signal: AbortSignal.timeout(30000) })).arrayBuffer());
    // a near-blank image means it hit the password page (or a blank load), not their site
    const st = await sharp(img).stats();
    if (st.channels.slice(0, 3).reduce((t: number, c: any) => t + c.stdev, 0) / 3 < 30) { console.error("demo shot: looks like the password page"); return null; }
    const buf = await sharp(img).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    const path = `pitch-shots/${siteId}-${Date.now()}.jpg`;
    const ab = new ArrayBuffer(buf.length); new Uint8Array(ab).set(buf);
    const { error } = await sb.storage.from("public-images").upload(path, ab, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (error) { console.error("demo shot upload", error.message); return null; }
    return sb.storage.from("public-images").getPublicUrl(path).data.publicUrl;
  } catch (e: any) { console.error("demo shot", e?.message); return null; }
}

async function valueIt(city: string, mls: string): Promise<any> {
  const found: any = await findSubject(city, { mls });
  // sold-pitch-v1: a home that isn't for sale any more is valued blind (only sales before it sold, in sale-date dollars)
  if (!found?.subject || found.subject.status !== "A") {
    const bc: any = await blindCma(city, mls);
    if (!bc.error) return { cma: bc.cma, mode: "sold", sold: bc.sold };
    if (!found?.subject) return { error: bc.error || found?.error || "Couldn't find that MLS® number." };
  }
  if (!found?.subject) return { error: found?.error || "Couldn't find that MLS® number in the listings cache." };
  if (!found.subject.sqft) return { error: "That listing has no square footage on file, so it can't be valued here. Use the CMA page and enter it by hand." };
  const cma: any = await runCma(city, found.subject);
  if (!cma?.comps?.length) return { error: "No comparable sales found for this home." };
  return { cma, mode: "active" };
}

export const POST: APIRoute = async ({ request, locals }) => {
  const access: any = (locals as any).adminAccess;
  if (!access?.isPlatformAdmin) return json({ ok: false, error: "Platform admin only." }, 403);
  const b: any = await request.json().catch(() => ({}));
  const sb = sbAdmin();
  const siteId = String(b.site_id || "");
  const mls = String(b.mls || "").replace(/[^A-Za-z0-9]/g, "");

  try {
    if (b.action === "prepare") {
      if (!UUID.test(siteId) || !mls) return json({ ok: false, error: "Pick an agent and enter an MLS® number." }, 400);
      const si = await siteInfo(sb, siteId); if (!si) return json({ ok: false, error: "Site not found." }, 404);
      const lc = await listingCity(sb, mls, si.city);
      const v: any = await valueIt(lc, mls); if (v.error) return json({ ok: false, error: v.error }, 400);
      const s = v.cma.subject;
      return json({ ok: true, mode: v.mode, sold: v.sold || null, city: lc, subject: { mls, image: s.image, address: s.address, status: s.status, listPrice: s.status === "A" ? s.listPrice : null, askPrice: s.listPrice || null, lastSold: s.lastSold || null, type: s.type || s.family, area: s.area, sqft: s.sqft, beds: s.beds, baths: s.baths, year: s.year, lot: s.lot, lat: s.lat, lng: s.lng },
        comps: v.cma.comps.map((c: any) => ({ mls: c.mls, image: c.image, address: c.address, area: c.area, soldPrice: c.soldPrice, soldDate: c.soldDate, adjusted: c.adjusted, weight: c.weight, sqft: c.sqft, beds: c.beds, baths: c.baths, year: c.year, lot: c.lot, distKm: c.distKm, lat: c.lat, lng: c.lng })),
        core: v.cma.confidence?.core || [0.94, 1.07], confidence: v.cma.confidence ? { level: v.cma.confidence.level, reasons: v.cma.confidence.reasons || [] } : null,
        ownSale: v.cma.ownSale || null, // pitch-own-sale-v1
        agent: { name: si.agent?.name || "", email: /@demo\.bc\.realestate$/i.test(si.agent?.email || "") ? "" : si.agent?.email || "" } });
    }

    // pitch-v2: preview the AI photo read in step 2 (the result is passed back to build, so it isn't paid for twice)
    // pitch-site-first-v1: a screenshot of their demo home page for the top of the site-first email
    if (b.action === "shot") {
      const m = String(b.data || "").match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
      if (!m || !UUID.test(siteId)) return json({ ok: false, error: "Paste or pick an image." }, 400);
      const buf = await sharp(Buffer.from(m[2], "base64")).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      const path = `pitch-shots/${siteId}-${Date.now()}.jpg`;
      const ab = new ArrayBuffer(buf.length); new Uint8Array(ab).set(buf);
      const { error } = await sb.storage.from("public-images").upload(path, ab, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
      if (error) return json({ ok: false, error: "Upload failed: " + error.message }, 500);
      return json({ ok: true, url: sb.storage.from("public-images").getPublicUrl(path).data.publicUrl });
    }

    if (b.action === "read") {
      if (!mls) return json({ ok: false, error: "No MLS® number." }, 400);
      const rr: any = await readCondition(mls, access);
      if (!rr || rr.error) return json({ ok: false, error: rr?.error || "Couldn't read the photos." }, 400);
      return json({ ok: true, read: rr });
    }

    if (b.action === "build") {
      if (!UUID.test(siteId) || !mls) return json({ ok: false, error: "Pick an agent and enter an MLS® number." }, 400);
      const name = String(b.name || "").trim().slice(0, 120), email = normEmailX(b.email);
      if (!name || !email) return json({ ok: false, error: "Agent name and real email are needed." }, 400);
      const si = await siteInfo(sb, siteId); if (!si) return json({ ok: false, error: "Site not found." }, 404);
      if (!/\.bc\.realestate$/.test(si.domain)) return json({ ok: false, error: "Pitches are for demo sites (name.bc.realestate) only." }, 400);
      if (!si.site.agent_id) return json({ ok: false, error: "That demo site has no login account." }, 400);
      const lc = await listingCity(sb, mls, si.city);
      const v: any = await valueIt(lc, mls); if (v.error) return json({ ok: false, error: v.error }, 400);
      const cma = v.cma, s = cma.subject, soldMode = v.mode === "sold", sold = v.sold || null;
      const skip = new Set((Array.isArray(b.skip) ? b.skip : []).map(String));
      const comps = cma.comps.filter((c: any) => !skip.has(String(c.mls)));
      // pitch-same-maths-v1: exactly the CMA page's maths: ticked comps' weights re-capped at 35%, then the weighted
      // average of the middle 80% of the weight (cma-trimmed-v1). The pitch builder page does the same in the browser.
      const ct = capTrim(comps); if (!ct) return json({ ok: false, error: "Tick at least one comp." }, 400);
      const sm = { likely: ct.likely };
      const core: number[] = cma.confidence?.core || [0.94, 1.07];
      const base = r1k(sm.likely), listPrice = s.status === "A" ? Number(s.listPrice) || null : null;

      // 1. AI photo read (saved into the report so the agent's click is instant)
      let read: any = null;
      if (b.read && typeof b.read === "object" && Number.isFinite(Number(b.read.suggested_pct))) read = { ...b.read, suggested_pct: Math.max(-25, Math.min(15, Math.round(Number(b.read.suggested_pct)))) };
      else { try { const rr: any = await readCondition(mls, access); if (rr && !rr.error) read = rr; } catch {} }
      // cma-slider-v1: the condition slider in the pitch builder wins; the report's photo read then shows the same %
      let pct = read ? Number(read.suggested_pct) || 0 : 0;
      if (b.cond != null && Number.isFinite(Number(b.cond))) { pct = Math.max(-25, Math.min(15, Math.round(Number(b.cond)))); if (read) read = { ...read, suggested_pct: pct }; }
      // pitch-own-sale-v1: blend in the home's own recent sale (Off / Light / Strong, as on the CMA page); condition only moves the comps part
      const os: any = cma.ownSale && b.ownMode !== "off" ? cma.ownSale : null;
      const ownW = os ? (b.ownMode === "strong" ? Math.min(0.6, (os.blend || 0) * (0.35 / 0.15)) : os.blend || 0) : 0;
      const withCond = r1k(base * (1 + pct / 100) * (1 - ownW) + (os ? os.adjusted * ownW : 0));

      // 2. shared CMA report (pitch mode)
      const agentName = name;
      const data: any = {
        v: 4, pitch: true, city: lc, mls, address: s.address, listPrice, listedAt: s.listedAt || null,
        likely: base, lo: r1k(base * core[0]), hi: r1k(base * core[1]), core, criteria: cma.criteria || "", activeCount: cma.activeCount || (cma.actives || []).length,
        confidence: cma.confidence ? { level: cma.confidence.level, reasons: cma.confidence.reasons || [] } : null,
        subject: { beds: s.beds, baths: s.baths, sqft: s.sqft, year: s.year, lot: s.lot, type: s.type || s.family, area: s.area },
        comps: comps.map((c: any) => ({ mls: c.mls, image: c.image, address: c.address, area: c.area, soldDate: c.soldDate, soldPrice: c.soldPrice, sqft: c.sqft, beds: c.beds, baths: c.baths, lot: c.lot, year: c.year, distKm: c.distKm, adjusted: c.adjusted, weight: ct.w[String(c.mls)] != null ? Math.round(ct.w[String(c.mls)] * 1000) / 10 : c.weight })), // report-comps-v2 + pitch-same-maths-v1: the share each comp actually had: weight for the report's Weight column
        actives: (cma.actives || []).filter((a: any) => String(a.mls) !== mls).map((a: any) => ({ mls: a.mls, image: a.image, address: a.address, area: a.area, price: a.price, sqft: a.sqft, beds: a.beds, year: a.year, listedAt: a.listedAt })),
        agent: { agentName, agentEmail: si.agent?.email && !/@demo\./.test(si.agent.email) ? si.agent.email : email, siteName: si.site.site_name || "", brokerage: si.agent?.brokerage || "" },
        generatedAt: new Date().toISOString(), ...(os && ownW ? { ownSale: { price: os.price, date: os.date, months: os.months, adjusted: os.adjusted, weight: Math.round(ownW * 100) / 100 } } : {}), ...(read ? { photoRead: read } : {}), ...(soldMode && sold ? { soldCheck: sold } : {}),
      };
      const { data: rep, error: rErr } = await sb.from("cma_reports").insert({ site_id: siteId, mls, person_key: null, data }).select("id").single();
      if (rErr || !rep) return json({ ok: false, error: "Couldn't save the report: " + (rErr?.message || "") }, 500);
      const reportUrl = `https://${si.domain}/report/${rep.id}`;

      // 3. CRM demo: the agent as their own contact and seller
      const key = keysFor(email, null)[0];
      await sb.from("crm_people").upsert({ site_id: siteId, person_key: key, display_name: name, email, manual: true, consent_express_on: new Date().toISOString().slice(0, 10), ...(soldMode ? {} : { listing_mls: mls, is_seller: true }), updated_at: new Date().toISOString() }, { onConflict: "site_id,person_key" });
      const crmUrl = `https://${si.domain}/crm-demo?t=${encodeURIComponent(signCrmDemo({ s: siteId, k: key, e: email, u: si.site.agent_id, x: Date.now() + 30 * 864e5 }))}`;
      // pitch-cma-link-v1: "Open your valuation" opens the CMA inside their own demo admin (same comps unticked);
      // sold-home pitches keep the report page, since the blind valuation only lives there
      const valuationUrl = soldMode ? reportUrl : `${crmUrl}&next=cma&mls=${encodeURIComponent(mls)}${skip.size ? `&skip=${encodeURIComponent(Array.from(skip).join(","))}` : ""}`;

      // pitch-all-links-v1: every "behind the scenes" feature links into their demo (the admin ones through the CRM demo sign-in)
      const featureLinks: Record<string, string> = {
        "Local guides": `https://${si.domain}/${si.city}/guides`,
        "CRM email builder": crmUrl + "&next=email", // opens their contact with the email box already open
        "Shortlists": crmUrl + "&next=shortlists",
        "Sessions": crmUrl + "&next=sessions",
        "Social posts and videos": crmUrl + "&next=social",
      };

      // 4. the email
      const first = name.split(/\s+/)[0];
      const addr = short(s.address);
      const areas: any[] = Array.isArray(read?.areas) ? read.areas : [];
      const nice = (a: string) => a.toLowerCase().replace("windows/exterior", "exterior").replace("overall finish", "finishes");
      const up = areas.filter((a) => /updated|renovated/.test(a.rating)).map((a) => nice(a.area));
      const dated = areas.filter((a) => a.rating === "dated").map((a) => nice(a.area));
      const list = (xs: string[]) => xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
      const saw = up.length || dated.length ? `picks up ${up.length ? "the updated " + list(up) : "the condition"}${dated.length ? ` (and the dated ${list(dated)})` : ""}, ` : "";
      let gap = "";
      if (listPrice) { const g = listPrice / withCond - 1; gap = Math.abs(g) < 0.02 ? `That's right in line with your ${money(listPrice)}.` : g < 0 ? `Your ${money(listPrice)} sits just under that.` : `That puts your ${money(listPrice)} about ${Math.round(g * 100)}% above where the comps land.`; }
      const valueLine = read
        ? `Comps alone put it around ${k(base)}. Then click "Read the photos & description" under Condition. The AI reviews your listing photos and write-up, ${saw}and lands it at about ${k(withCond)}. ${gap} Curious whether that matches your read.`
        : `Comps alone put it around ${k(base)}. Click "Read the photos & description" under Condition and the AI reviews your listing photos and write-up to adjust for condition. ${gap} Curious whether that matches your read.`;
      const pw = env("DEMO_ACCESS_CODE");
      const soldWhen = sold?.date ? new Date(sold.date + "T12:00:00").toLocaleDateString("en-CA", { month: "long", year: "numeric" }) : "";
      let soldLine = "";
      if (soldMode && sold?.price) { const e = withCond / sold.price - 1, pc = Math.round(Math.abs(e) * 100); soldLine = pc <= 2 ? `It actually sold for ${money(sold.price)}, so the tool was within ${Math.max(1, pc)}%.` : `It actually sold for ${money(sold.price)}, so the tool came in about ${pc}% ${e < 0 ? "under" : "over"}.`; }
      const soldValue = read
        ? `To keep it honest, it only used sales from before yours. Comps alone put it around ${k(base)}. Then click "Let AI check the condition" at the top. The AI reviews the listing photos and write-up, ${saw}and lands it at about ${k(withCond)}. ${soldLine} Curious whether that matches what you remember about the house.`
        : `To keep it honest, it only used sales from before yours. Comps alone put it around ${k(base)}. ${soldLine} Click "Let AI check the condition" at the top and the AI adjusts for condition from the listing photos. Curious whether that matches what you remember about the house.`;
      let subject = soldMode ? `How my valuation tool did on ${addr}` : `Ran your ${addr.replace(/^\d+\s+/, "")} listing through something I'm building`;
      const intro = soldMode
        ? `I've been building a valuation tool and wanted to see how it does on a real sale, so I ran ${addr}, which you sold${soldWhen ? ` in ${soldWhen}` : ""}:`
        : `I ran your listing at ${addr} through a valuation tool I've been building:`;
      // pitch-email-v2: skimmable: short personal opening, then **bold** mini-headings with bullets
      let body = `Hi ${first},

${intro}

${valuationUrl}

${(soldMode ? soldValue : valueLine).replace(/\s+/g, " ").trim()}

**Where it helps**
• With a buyer: ${soldMode ? "run any listing they like" : "run a listing like this one"} to see whether the price is right before you write an offer.
• With a seller: at 100 days and no deal, show them where the market really is, from real sales, in one link like this one.

**Your demo site**
https://${si.domain}${pw ? `\nPassword: ${pw}` : ""}

**What's behind the scenes**
• Local guides: answer a few questions about your area and the AI writes a polished article. Unique local content is what Google rewards, and the big portals can't copy it.
• CRM email builder: suggests a topic for each client and drops in market stats and graphs with a click.
• Shortlists: hand-pick homes and send them as a private web page instead of a pile of links.
• Sessions: see what each buyer actually looked at (which homes, how many photos, how long, what they skipped). Learn what they really want, not just what they tell you.
• Social posts and videos: turn a listing, a market update or one of your guides into ready-to-post social content, including short videos, in a click.

**Try the CRM now**
This link signs you in as your own contact${soldMode ? "" : ", set up as the seller of your listing"}. Send yourself an email and see what your clients would get:
${crmUrl}

It's all still in beta while I wait on VIREB approval and finish the company setup, so it's private for now (hence the password). That's why your honest take matters so much right now, especially on the numbers.

Chris`;
      // pitch-video-v1: "Lead with their market video" version (for agents who already post market stats)
      if (b.style === "video") {
        const cityName = si.city.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
        let stats = "";
        try {
          const { data: ix } = await sb.from("market_indexes").select("ticker").eq("city", si.city).is("prop_type", null).is("area_slug", null).is("parent_ticker", null).limit(1);
          const tk = ix?.[0]?.ticker;
          if (tk) {
            const now = new Date(), thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
            const { data: mm } = await sb.from("market_months").select("month, sold_count, sale_to_list").eq("ticker", tk).lt("month", thisMonth).order("month", { ascending: false }).limit(13);
            const done = (mm || []).slice(1, 13); // skip the latest month (sales still being reported)
            const sales = done.reduce((t: number, r: any) => t + (Number(r.sold_count) || 0), 0);
            const stl = Number(done[0]?.sale_to_list) || 0;
            if (sales > 0) stats = `It pulls from a live index of the ${cityName} market: ${sales.toLocaleString("en-CA")} sales in the last 12 months${stl ? `, homes selling at about ${Math.round(stl * 100)}% of asking` : ""}, and where prices are heading.`;
          }
        } catch {}
        subject = `Your ${cityName} market update, as a video`;
        body = `Hi ${first},

I see you post ${cityName} market updates, so I made you a version that moves. It's a short market video for Reels and Facebook, branded to you, made in about a minute:

${featureLinks["Social posts and videos"]}

${stats ? stats + " " : ""}Pick a date range on the chart, hit Make content, and it builds the video, the numbers and the caption for you. Your next market post is a click, not a screenshot.

**Where it helps**
• Your market post, but with a trend line and your branding, so people share it.
• Same tool does square image posts, plus New listing and Just sold videos.

**Your demo site**
https://${si.domain}${pw ? `\nPassword: ${pw}` : ""}

**What's behind the scenes**
• Valuations: I ran ${soldMode ? `${addr}, which you sold,` : `your ${addr} listing`} through it. ${(soldMode ? soldValue : valueLine).replace(/\s+/g, " ").trim()}
${valuationUrl}
• Local guides: answer a few questions about your area and the AI writes a polished article. Unique local content is what Google rewards, and the portals can't copy it.
• CRM email builder: suggests a topic for each client and drops in market stats and graphs with a click.
• Shortlists: hand-pick homes and send them as a private web page instead of a pile of links.
• Sessions: see what each buyer actually looked at (which homes, how many photos, how long, what they skipped).

**Try the CRM now**
This link signs you in as your own contact${soldMode ? "" : ", set up as the seller of your listing"}. Send yourself an email and see what your clients would get:
${crmUrl}

It's all still in beta while I wait on VIREB approval, so it's private for now (hence the password). That's why your honest take matters. Would you post the video?

Chris`;
      }
      // pitch-site-first-v1: "Lead with their demo site": the 30-second search test against their current site first,
      // then the tools as things to try, then the honest Google part. Rendered by lib/pitchSiteEmail.
      let shot: string | null = null;
      if (b.style === "site") {
        shot = await grabDemoShot(sb, siteId, si.domain);
        const cityName = si.city.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
        const theirs = /^https?:\/\/[^\s]+$/i.test(String(b.their_search || "").trim()) ? String(b.their_search).trim() : "";
        let hood = String(s.area || "").replace(/^[A-Za-z]{2}\s+/, "").trim() || "[neighbourhood]";
        // pitch-test-price-v1: fill the 30-second test from live listings: 2 bed condos in their listing's area
        // (or the whole city if the area has fewer than 3), "under" a round price above most of them
        let testWhere = hood, testPrice = "[$price]";
        try {
          const { data: me } = await sb.from("listing_rows").select("normalized_area, normalized_city").eq("mls_number", mls).limit(1);
          const na = me?.[0]?.normalized_area, nc = me?.[0]?.normalized_city || si.city;
          const q = () => sb.from("listing_rows").select("price, normalized_area").eq("status", "A").eq("normalized_city", nc).ilike("normalized_type", "%condo%").eq("beds", 2).gt("price", 0).limit(500);
          let rows: any[] = (await q()).data || [];
          const inHood = na ? rows.filter((r) => r.normalized_area === na) : [];
          if (inHood.length >= 3) rows = inHood; else testWhere = cityName;
          const ps = rows.map((r) => Number(r.price)).filter((v) => v > 0).sort((a, b) => a - b);
          if (ps.length >= 3) { const p75 = ps[Math.floor(ps.length * 0.75)]; const step = p75 >= 1e6 ? 100000 : 50000; testPrice = "$" + Math.round(Math.ceil(p75 / step) * step / 1000) + "K"; }
        } catch {}
        subject = `I built you a website, ${first}`;
        body = `Hi ${first},

I built a demo website for you. Have a look around. It takes about 2 minutes.

[[SITE]]

## The 30-second test
> On ${theirs ? `[your current site](${theirs})` : "your current site"}, find a **2 bed condo in ${testWhere} under ${testPrice}**. Then try it on [this one](https://${si.domain}).
Most agent sites make buyers fight clunky filters and sign-up walls, so they go back to realtor.ca. On yours, they pick an area, a type and a price, and they're looking at the right homes on a map.

## While you're in there, try these
• CMA tool: ${soldMode ? `${addr}, which you sold, [valued blind here](${valuationUrl}).` : `Your listing at ${addr}, [valued here](${valuationUrl}).`} Click "Read the photos & description" to have the AI read the photos.
• CRM: [You're set up as your own contact](${crmUrl}). See which homes each buyer looked at, and for how long.
• Shortlists: Hand-pick homes and send them as one private page.

## The honest part about Google
No agent site will outrank realtor.ca for "${cityName} homes for sale." The way you get found is local content only you can write.
>> Your listing pages are for visitors. | Your guides are for Google.
**Ideas to write about**
✓ Areas and home types: an area (${hood}), a home type (condos), or combine them (waterfront in ${hood}). Combined pages are the easiest to rank.
✓ Buyers: first-time buyers, downsizers, out-of-province movers.
✓ Right from your site: browse to a listing you like or a market graph, and click its **Make content** button.
✓ Still stuck? Start a guide and it suggests topics from popular Google searches, and from your own Search Console once your site is live.
Answer a few questions in your own words, and the AI turns it into a finished page.

## ★ The plan: one guide a week
Share each one with the social maker. It turns it into a square post or a short video for Instagram and Facebook that links back to your site.
**A year from now you'll have 50 local pages that nobody else has.**

---
It's in beta while I finish board approval, so the site is private for now. Every page has a **Feedback** button, so send me questions or anything that bugs you right from that page. Honest feedback is what I'm after.

**Chris Crump**`;
      }
      return json({ ok: true, to: email, subject, body, links: featureLinks, style: b.style || "cma", siteDomain: si.domain, shot, valuationUrl, reportUrl, photo: s.image ? String(s.image).replace(/class=small\b/, "class=medium") : null, address: short(s.address), crmUrl, siteUrl: `https://${si.domain}`, numbers: { compsAlone: base, withCondition: withCond, pct, ownWeight: Math.round(ownW * 100), listPrice, comps: comps.length, sold: sold?.price || null }, mode: v.mode, photoRead: !!read });
    }

    // pitch-log-v1: the "Who's had a demo" list on the pitch page
    if (b.action === "log") {
      const { data: sites } = await sb.from("sites").select("id, site_name, domain").ilike("domain", "%.bc.realestate").order("site_name");
      const { data: rows } = await sb.from("agent_pitches").select("*").order("sent_at", { ascending: false }).limit(500);
      return json({ ok: true, sites: sites || [], pitches: rows || [] });
    }
    if (b.action === "mark") { // sent some other way (text, Gmail, in person)
      if (!UUID.test(siteId)) return json({ ok: false, error: "Pick a site." }, 400);
      const { data: st } = await sb.from("sites").select("domain, site_name").eq("id", siteId).maybeSingle();
      const { error } = await sb.from("agent_pitches").insert({ site_id: siteId, domain: st?.domain || null, agent_name: String(b.name || st?.site_name || "").slice(0, 120) || null, channel: "manual", notes: String(b.notes || "").slice(0, 500) || null, sent_at: b.sent_at && /^\d{4}-\d{2}-\d{2}$/.test(String(b.sent_at)) ? `${b.sent_at}T12:00:00Z` : new Date().toISOString() });
      return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
    }
    if (b.action === "status") {
      if (!UUID.test(String(b.id || ""))) return json({ ok: false, error: "No pitch." }, 400);
      const upd: any = { updated_at: new Date().toISOString() };
      if (b.status != null) upd.status = String(b.status).slice(0, 40);
      if (b.notes != null) upd.notes = String(b.notes).slice(0, 1000);
      const { error } = await sb.from("agent_pitches").update(upd).eq("id", b.id);
      return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true });
    }

    if (b.action === "send" || b.action === "preview") {
      const to = normEmailX(b.to), subject = String(b.subject || "").trim().slice(0, 200); let text = String(b.body || "").trim();
      if (b.action === "send" && (!to || !subject || !text)) return json({ ok: false, error: "Needs a To address, subject and message." }, 400);
      const rkey = env("RESEND_API_KEY"); if (!rkey && b.action === "send") return json({ ok: false, error: "RESEND_API_KEY is not set." }, 500);
      const myName = env("DEFAULT_AGENT_NAME") || "Chris Crump", myEmail = env("DEFAULT_AGENT_EMAIL") || "chris@crump.ca";
      const senderDomain = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
      const from = `${myName} <${myName.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, "") || "chris"}@${senderDomain}>`;
      // pitch-photo-v1: optional small photo of their own listing at the top, linking to their report
      let photoHtml = "";
      const ph = String(b.photo || ""), phLink = String(b.photo_link || "");
      if (/^https:\/\/(cdn\.repliers\.io|[a-z0-9.-]*bc\.realestate)\//i.test(ph)) {
        // pitch-card-v1: their listing as a card (photo, address, price, the CMA numbers, a button), not a loose photo
        const c: any = b.card || {}, link = /^https:\/\//.test(phLink) ? esc(phLink) : "";
        const n = (v: any) => (Number(v) > 0 ? Number(v) : 0);
        const lines = [
          n(c.sold) ? `Sold for <b>${money(n(c.sold))}</b>` : n(c.listPrice) ? `Listed at <b>${money(n(c.listPrice))}</b>` : "",
          n(c.compsAlone) ? `Comps ${k(n(c.compsAlone))}${n(c.withCondition) && n(c.withCondition) !== n(c.compsAlone) ? ` &rarr; with condition <b style="color:#2f6f73">${k(n(c.withCondition))}</b>` : ""}` : "",
        ].filter(Boolean).map((t) => `<div style="font-size:13px;color:#444444;margin:2px 0">${t}</div>`).join("");
        // pitch-card-stack-v1: photo on top, text underneath, so it reads well on a phone (side by side squeezed the text into a thin column)
        const img = `<img src="${esc(ph)}" width="560" alt="${esc(String(b.photo_alt || "Your listing"))}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:10px 10px 0 0">`;
        const photoCell = `<td height="200" bgcolor="#e9e5db" background="${esc(ph)}" style="padding:0;height:200px;background-color:#e9e5db;background-image:url('${esc(ph)}');background-size:cover;background-position:center;border-radius:10px 10px 0 0">`
          + `<!--[if mso]>${img}<![endif]--><!--[if !mso]><!-->${link ? `<a href="${link}" style="display:block;width:100%;height:200px;text-decoration:none">&nbsp;</a>` : `<div style="height:200px">&nbsp;</div>`}<!--<![endif]--></td>`;
        photoHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 0 20px;border:1px solid #e4e0d6;border-radius:10px;background:#faf9f6;border-collapse:separate">`
          + `<tr>${photoCell}</tr>`
          + `<tr><td style="padding:12px 16px 14px;font-family:Arial,Helvetica,sans-serif">`
          + `<div style="font-size:10.5px;letter-spacing:1px;font-weight:bold;color:#2f6f73;text-transform:uppercase">${c.sold ? "Your sale &middot; blind CMA" : "Your listing &middot; quick CMA"}</div>`
          + `<div style="font-size:18px;font-weight:bold;color:#1a1a1a;margin:4px 0 6px;line-height:1.25">${esc(String(b.photo_alt || ""))}</div>${lines}`
          + `</td></tr></table>`;
      }
      // pitch-feature-links-v1: [Label](url) in the message becomes a bold link (HTML) or "Label (url)" (plain text)
      const mdLinks: string[] = [];
      const fl: Record<string, string> = {};
      if (b.links && typeof b.links === "object") for (const [lk, lu] of Object.entries(b.links)) if (typeof lu === "string" && /^https:\/\//.test(lu) && String(lk).length <= 40) fl[String(lk)] = lu;
      const linked = (t: string) => t.replace(/^• ([^:\n]{2,40}):/gm, (m0, l) => (fl[l] ? `• [${l}](${fl[l]}):` : m0));
      text = linked(text);
      let html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1a1a1a;max-width:600px">${photoHtml}${esc(text).replace(/\[([^\]\n]{1,60})\]\((https?:\/\/[^\s)]+)\)/g, (_m, l, u) => { mdLinks.push(`<a href="${u}" style="color:#1f6b60">${l}</a>`); return `\u0001${mdLinks.length - 1}\u0001`; }).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#1f6b60;font-weight:bold">${/\/report\/|next=cma/.test(u) ? "Open your valuation &rarr;" : /\/crm-demo/.test(u) ? "Open your CRM demo &rarr;" : u.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>`).replace(/\*\*([^*\n]+)\*\*/g, '<strong style="font-size:16px;color:#1f2a2a">$1</strong>').replace(/^• ([^:\n]{2,40}):/gm, "&bull; <strong>$1:</strong>").replace(/^• /gm, "&bull; ").replace(/\n/g, "<br>").replace(/\u0001(\d+)\u0001/g, (_m, i) => mdLinks[Number(i)] || "")}</div>`;
      let plainText = text.replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/\[([^\]\n]{1,60})\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)");
      if (b.style === "site") { // pitch-site-first-v1
        const dom = String(b.site_domain || "").toLowerCase();
        if (!/^[a-z0-9-]+\.bc\.realestate$/.test(dom)) return json({ ok: false, error: "Make the pitch again (no demo site on this draft)." }, 400);
        const card = { domain: dom, password: env("DEMO_ACCESS_CODE"), shot: /^https:\/\/[a-z0-9.-]+\.supabase\.co\//i.test(String(b.shot || "")) ? String(b.shot) : "" };
        html = renderSiteEmail(text, card); plainText = plainSiteEmail(text, card);
        const left = text.replace(/\[\[SITE\]\]/g, "").match(/\[(\$?[a-z][a-z ]{1,24}|\$price)\](?!\()/i);
        if (b.action === "send" && left) return json({ ok: false, error: `Fill in ${left[0]} in the message first.` }, 400);
      }
      if (b.action === "preview") return json({ ok: true, html, from });
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${rkey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], ...(b.bcc_me ? { bcc: [myEmail] } : {}), reply_to: myEmail, subject, text: plainText, html }),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, error: j?.message || "Resend error " + r.status }, 502);
      // pitch-log-v1: remember who got a demo (opens, clicks and demo sign-ins are filled in later)
      try {
        const pl: any = b.pitch || {};
        const selfTest = [env("DEFAULT_AGENT_EMAIL") || "chris@crump.ca", "chris@crump.ca"].map((x) => x.toLowerCase()).includes(String(to).toLowerCase()); // pitch-log-v3: tests sent to yourself aren't logged
        if (!selfTest && UUID.test(String(pl.site_id || ""))) {
          const { data: st } = await sb.from("sites").select("domain").eq("id", pl.site_id).maybeSingle();
          await sb.from("agent_pitches").insert({ site_id: pl.site_id, domain: String(st?.domain || "") || null, agent_name: String(pl.name || "").slice(0, 120) || null, sent_to: to, subject, mls: String(pl.mls || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || null, address: String(pl.address || "").slice(0, 200) || null, report_url: /^https:\/\//.test(String(pl.report_url || "")) ? String(pl.report_url).slice(0, 300) : null, channel: "email", provider_id: j.id || null });
        }
      } catch (e) { console.error("pitch log failed", e); }
      return json({ ok: true, id: j.id, from });
    }
    return json({ ok: false, error: "Unknown action" }, 400);
  } catch (e: any) {
    return json({ ok: false, error: e?.message || "Something went wrong." }, 500);
  }
};
