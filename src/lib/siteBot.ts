// site-chat-bot-v1: the automated assistant on public sites, used when nobody is online to chat.
// Answers ONLY from the site's own data (listings, market numbers). Anything about value, offers, financing, legal or
// agency goes to the agent: it collects contact details (with consent) and sends a lead through /api/intent-lead.
import { env } from "./demoChat";
import { logAi } from "./aiLog";

const MODEL = () => env("SITE_BOT_MODEL") || "claude-haiku-5-5";
const money = (v: any) => (Number(v) > 0 ? "$" + Math.round(Number(v)).toLocaleString("en-CA") : "");
const cityKeys = (c: any) => { const s = String(c || "").trim().toLowerCase().replace(/\s+/g, "-"); return Array.from(new Set([s, s.replace(/-/g, " ")])); }; // city-keys-v1: towns are stored as "black creek", URLs say black-creek
const titleCity = (c: string) => c.replace(/-/g, " ").replace(/\b\w/g, (x) => x.toUpperCase());

const TOOLS = [
  { name: "search_listings", description: "Search homes currently for sale on this site. Use for 'what's for sale', 'anything under $X', 'condos in <area>'. Returns up to 8.",
    input_schema: { type: "object", properties: {
      city: { type: "string", description: "city slug, e.g. nanaimo, parksville, fernie" },
      type: { type: "string", description: "house, condo, townhouse, mobile, land (optional)" },
      area: { type: "string", description: "neighbourhood name, partial is fine (optional)" },
      min_beds: { type: "number" }, max_price: { type: "number" }, min_price: { type: "number" },
      waterfront: { type: "boolean" },
      sort: { type: "string", enum: ["newest", "price_low", "price_high"], description: "default newest" },
      offset: { type: "number", description: "skip this many, for 'show me more' (5, 10, ...)" } }, required: ["city"] } },
  { name: "area_breakdown", description: "Which neighbourhoods currently have matching homes for sale, with a count and price range for each. Use for 'which areas have mobiles under $300K' or 'where are the cheapest condos'.",
    input_schema: { type: "object", properties: { city: { type: "string" }, type: { type: "string" }, min_beds: { type: "number" }, max_price: { type: "number" }, min_price: { type: "number" } }, required: ["city"] } },
  { name: "get_listing", description: "Full facts for one listing by MLS number or street address (taxes, strata fees, lot, year built, open house, rooms by floor with sizes, whether a floor plan is on the listing, description).",
    input_schema: { type: "object", properties: { mls: { type: "string" }, address: { type: "string" } } } },
  { name: "market_snapshot", description: "Live numbers for a city (and optional home type): how many for sale, median and range of asking prices.",
    input_schema: { type: "object", properties: { city: { type: "string" }, type: { type: "string" } }, required: ["city"] } },
  // bot-history-v1: past market numbers (the same data as the market-intelligence page)
  { name: "market_history", description: "How prices and sales have changed over time in a city (and optional home type), from sold data: yearly median sold price, sales count, the sold price index and the % change since a year or month. Use for 'how much has the market gone up since 2022', 'are prices falling', 'what did condos sell for in 2021'.",
    input_schema: { type: "object", properties: { city: { type: "string", description: "city slug, e.g. nanaimo, fernie" }, type: { type: "string", description: "house, condo, townhouse, mobile (optional)" }, since: { type: "string", description: "start year or month, e.g. 2022 or 2022-06 (optional, default 5 years ago)" } }, required: ["city"] } },
  { name: "send_list", description: "Email or text the visitor a list of homes from this chat (with links). Only call after they've given an email or phone and asked for it. Also lets the agent know.",
    input_schema: { type: "object", properties: { email: { type: "string" }, phone: { type: "string" }, name: { type: "string" }, mls: { type: "array", items: { type: "string" }, description: "MLS numbers of the homes to send" } }, required: ["mls"] } },
  { name: "request_follow_up", description: "Send the visitor's question to the agent so they follow up personally. Only call after the visitor has given their name and an email or phone AND agreed to be contacted.",
    input_schema: { type: "object", properties: { name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, question: { type: "string", description: "what they want help with, in a sentence or two" } }, required: ["name", "question"] } },
];

const COLS = "mls_number, address, price, beds, baths, sqft, normalized_type, normalized_area, normalized_city, year_built, lot_size_sqft, lot_size_acres, waterfront, status";
const brief = (r: any) => ({ mls: r.mls_number, url: `/${String(r.normalized_city || "").toLowerCase().replace(/\s+/g, "-")}/listing/${encodeURIComponent(String(r.mls_number || ""))}`, address: String(r.address || "").split(",")[0], price: money(r.price), beds: r.beds, baths: r.baths, sqft: r.sqft, type: r.normalized_type, area: r.normalized_area, city: titleCity(String(r.normalized_city || "")) });

// listing-tax-v1: property tax can sit in different places depending on the board (taxes.annualAmount, details, ...):
// take the first tax-looking number anywhere in the listing, with its year if there is one
function findTax(raw: any): any {
  if (!raw) return null;
  const t = raw.taxes;
  if (t && typeof t === "object" && Number(t.annualAmount) > 0) return { annual: money(t.annualAmount), year: t.assessmentYear || null };
  let hit: any = null;
  const walk = (o: any, depth: number) => {
    if (hit || !o || typeof o !== "object" || depth > 5) return;
    for (const [k, v] of Object.entries(o)) {
      if (hit) return;
      if (/tax/i.test(k) && !/exempt|incl|gst|pst|transfer/i.test(k)) {
        if (typeof v === "number" || (typeof v === "string" && /^\$?[\d,.]+$/.test(v.trim()))) { const n = Number(String(v).replace(/[$,]/g, "")); if (n > 50) { hit = { annual: money(n), year: (o as any).taxYear || (o as any).assessmentYear || null }; return; } }
        if (v && typeof v === "object" && Number((v as any).annualAmount) > 0) { hit = { annual: money((v as any).annualAmount), year: (v as any).assessmentYear || null }; return; }
      }
      if (v && typeof v === "object") walk(v, depth + 1);
    }
  };
  walk(raw, 0);
  return hit;
}

// listing-tax-v2: property tax straight from Repliers (2.5s max) for listings whose stored copy doesn't have it yet
async function liveTax(mls: string): Promise<any> {
  const key = env("REPLIERS_API_KEY"); if (!key || !mls) return null;
  const base = env("REPLIERS_BASE_URL") || "https://api.repliers.io";
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 2500);
  try {
    const r = await fetch(`${base}/listings?mlsNumber=${encodeURIComponent(mls)}&fields=mlsNumber,taxes&listings=true`, { headers: { "REPLIERS-API-KEY": key }, signal: ctl.signal });
    if (!r.ok) return null;
    const j: any = await r.json();
    const withTax = (j?.listings || []).map((l: any) => l?.taxes).filter((x: any) => Number(x?.annualAmount) > 0);
    const best = withTax.find((x: any) => x.assessmentYear) || withTax[0];
    return best ? { annual: money(best.annualAmount), year: best.assessmentYear || null } : null;
  } finally { clearTimeout(t); }
}

// listing-rooms-v1: room list by floor (with sizes) and whether a floor plan is on file, so the assistant can answer
// "how big is the kitchen?" or "is there a floor plan?" instead of saying it doesn't have them.
async function roomsAndPlans(sb: any, r: any) {
  const keys = [r.mls_number, r.id].filter(Boolean).map(String);
  const [rooms, plans] = await Promise.all([
    keys.length ? sb.from("listing_rooms").select("*").in("listing_id", keys).limit(60) : { data: [] },
    r.id ? sb.from("listing_floorplans").select("image_url").eq("listing_id", String(r.id)).limit(6) : { data: [] },
  ]);
  const byFloor: Record<string, string[]> = {};
  for (const x of rooms.data || []) {
    const name = String(x.label || x.room_label || x.room_type || x.description || "").trim(); if (!name) continue;
    const size = [x.length, x.width].filter(Boolean).join(" x ") || String(x.dimensions || "");
    (byFloor[String(x.level || "Other").trim() || "Other"] ||= []).push(size ? `${name} (${size})` : name);
  }
  const planCount = (plans.data || []).length;
  return {
    rooms_by_floor: Object.keys(byFloor).length ? byFloor : null,
    floor_plan: planCount ? `Yes: ${planCount} floor plan image${planCount > 1 ? "s" : ""} on the listing. Tell them to tap the Floorplan button at the top of the listing to open it.`
      : "Not on file for this listing.",
    // No real plan: the room-size map stands in for it (see the Floor plans rule in the prompt)
    room_map_url: !planCount && Object.keys(byFloor).length && r.mls_number ? `/api/room-map?mls=${encodeURIComponent(String(r.mls_number))}` : null,
  };
}

async function runTool(sb: any, name: string, input: any, ctx: any): Promise<any> {
  if (name === "search_listings") {
    let q = sb.from("listing_rows").select(COLS).eq("status", "A").in("normalized_city", cityKeys(input.city || ctx.city)).gt("price", 10000);
    if (input.type) q = q.ilike("normalized_type", `%${String(input.type).toLowerCase()}%`);
    if (input.area) q = q.ilike("normalized_area", `%${String(input.area)}%`);
    if (input.min_beds) q = q.gte("beds", Number(input.min_beds));
    if (input.max_price) q = q.lte("price", Number(input.max_price));
    if (input.min_price) q = q.gte("price", Number(input.min_price));
    if (input.waterfront) q = q.eq("waterfront", true);
    const off = Math.max(0, Math.floor(Number(input.offset) || 0));
    q = input.sort === "price_low" ? q.order("price", { ascending: true }) : input.sort === "price_high" ? q.order("price", { ascending: false }) : q.order("listed_at", { ascending: false });
    const { data } = await q.range(off, off + 5);
    const rows = (data || []).slice(0, 5);
    return { results: rows.map(brief), showing: rows.length ? `${off + 1} to ${off + rows.length}` : "none", more: (data || []).length > 5 ? `Yes. For the next ones call again with offset ${off + 5}.` : "No, that's all of them." };
  }
  if (name === "area_breakdown") {
    let q = sb.from("listing_rows").select("price, normalized_area").eq("status", "A").in("normalized_city", cityKeys(input.city || ctx.city)).gt("price", 10000).limit(3000);
    if (input.type) q = q.ilike("normalized_type", `%${String(input.type).toLowerCase()}%`);
    if (input.min_beds) q = q.gte("beds", Number(input.min_beds));
    if (input.max_price) q = q.lte("price", Number(input.max_price));
    if (input.min_price) q = q.gte("price", Number(input.min_price));
    const { data } = await q;
    const by: Record<string, number[]> = {};
    for (const r of data || []) (by[String(r.normalized_area || "Other")] ||= []).push(Number(r.price));
    const areas = Object.entries(by).map(([area, ps]) => ({ area, count: ps.length, from: money(Math.min(...ps)), to: money(Math.max(...ps)) })).sort((a, b) => b.count - a.count);
    return areas.length ? { total: (data || []).length, areas } : { error: "Nothing matching is for sale right now." };
  }
  if (name === "get_listing") {
    let q = sb.from("listing_rows").select(COLS + ", id, description, listed_at, building_name, raw");
    if (input.mls) q = q.eq("mls_number", String(input.mls).replace(/[^A-Za-z0-9]/g, ""));
    else if (input.address) {
      // address-match-v1: match on the numbers and the street name only, so "Drive" finds "Dr", "#22 6245" finds "22 6245" etc.
      const TYPES = /^(drive|dr|road|rd|street|st|avenue|ave|av|crescent|cres|cr|place|pl|way|boulevard|blvd|lane|ln|court|crt|ct|terrace|terr|trail|trl|highway|hwy|close|cl|circle|cir|gate|parkway|pkwy|square|sq|row|hill|heights|hts|unit|suite|apt|north|south|east|west|n|s|e|w|bc|british|columbia)$/i;
      const words = String(input.address).toLowerCase().split(",")[0].replace(/[#.]/g, " ").split(/[\s-]+/).filter(Boolean).filter((w) => !TYPES.test(w)).slice(0, 5);
      if (!words.length) return { error: "Need a street address." };
      for (const w of words) q = q.ilike("address", `%${w.replace(/[%_]/g, "")}%`);
    }
    else return { error: "Need an MLS number or address." };
    const { data } = await q.limit(8);
    // prefer the one whose numbers match as whole numbers (so "22 6245" isn't "#122 6245")
    const nums = String(input.address || "").match(/\d+[a-z]?/gi) || [];
    const whole = (a: string) => { const t = String(a || "").toLowerCase().split(/[^a-z0-9]+/); return nums.every((n) => t.includes(n.toLowerCase())); };
    const r = (data || []).find((x: any) => whole(x.address)) || data?.[0]; if (!r) return { error: "Not found on this site." };
    const raw = r.raw || {};
    // listing-tax-v2: not stored yet (the listing refresh adds it over time)? ask Repliers for just the tax, quickly
    let tax = findTax(raw);
    if (!tax) tax = await liveTax(String(r.mls_number || "")).catch(() => null);
    return { ...brief(r), status: r.status === "A" ? "for sale" : "not currently for sale", year_built: r.year_built, lot: r.lot_size_acres ? r.lot_size_acres + " acres" : r.lot_size_sqft ? r.lot_size_sqft + " sq ft" : null,
      building: r.building_name || null, waterfront: !!r.waterfront, listed: r.listed_at ? String(r.listed_at).slice(0, 10) : null,
      taxes: tax, strata_fees: raw?.condominium?.fees || null, open_house: raw?.openHouse || null,
      details: JSON.stringify(raw?.details || {}).slice(0, 1500), description: String(r.description || "").slice(0, 1500),
      ...(await roomsAndPlans(sb, r)) };
  }
  if (name === "market_snapshot") {
    let q = sb.from("listing_rows").select("price").eq("status", "A").in("normalized_city", cityKeys(input.city || ctx.city)).gt("price", 10000).limit(3000);
    if (input.type) q = q.ilike("normalized_type", `%${String(input.type).toLowerCase()}%`);
    const { data } = await q;
    const ps = (data || []).map((x: any) => Number(x.price)).sort((a: number, b: number) => a - b);
    if (!ps.length) return { error: "No live listings found for that." };
    return { for_sale: ps.length, median_asking: money(ps[Math.floor(ps.length / 2)]), lowest: money(ps[0]), highest: money(ps[ps.length - 1]) };
  }
  // bot-history-v1: index + monthly stats behind /[city]/market-intelligence
  if (name === "market_history") {
    const slug = String(input.city || ctx.city).toLowerCase().replace(/\s+/g, "-"), keys = Array.from(new Set([slug, slug.replace(/-/g, " ")]));
    const m0 = String(input.since || "").match(/^(\d{4})(?:-(\d{1,2}))?/);
    const fromYear = m0 ? Number(m0[1]) : new Date().getFullYear() - 5;
    const from = m0 ? `${m0[1]}-${String(m0[2] || "1").padStart(2, "0")}-01` : `${fromYear}-01-01`;
    const thisMonth = new Date().toISOString().slice(0, 7) + "-01";
    const { data: comps } = await sb.from("market_indexes").select("ticker, city").is("prop_type", null).is("area_slug", null).is("parent_ticker", null).in("city", keys);
    const comp = comps?.[0]; let ticker = comp?.ticker || "", typeNote = "all home types";
    if (comp && input.type) {
      const { data: kids } = await sb.from("market_indexes").select("ticker, name, prop_type").eq("parent_ticker", comp.ticker).not("prop_type", "is", null);
      const want = String(input.type).toLowerCase().replace(/s$/, "");
      const k = (kids || []).find((x: any) => String(x.prop_type || "").toLowerCase().includes(want) || String(x.name || "").toLowerCase().includes(want));
      if (k) { ticker = k.ticker; typeNote = String(k.prop_type); } else typeNote = `all home types (no separate ${input.type} index; types available: ${(kids || []).map((x: any) => x.prop_type).join(", ") || "none"})`;
    }
    const out: any = { city: titleCity(slug), type: typeNote, from: from.slice(0, 7), page: `/${slug}/market-intelligence` };
    if (ticker) {
      const { data: mm } = await sb.from("market_months").select("month, sold_index, sold_count, sale_to_list, thin").eq("ticker", ticker).gte("month", from).lt("month", thisMonth).order("month").limit(400);
      const rows = (mm || []).filter((r: any) => r.sold_index != null);
      if (rows.length >= 2) {
        const avg = (xs: any[]) => xs.reduce((t, r) => t + Number(r.sold_index), 0) / xs.length;
        const start = avg(rows.slice(0, 3)), end = avg(rows.slice(-3));
        out.sold_price_index = { start_months: rows.slice(0, 3).map((r: any) => String(r.month).slice(0, 7)), latest_months: rows.slice(-3).map((r: any) => String(r.month).slice(0, 7)),
          start: Math.round(start), latest: Math.round(end), change_pct: Math.round(((end - start) / start) * 1000) / 10, note: "3-month averages of the sold price index, which adjusts for the mix of homes sold" };
        const yr: Record<string, any> = {};
        for (const r of rows) { const y = String(r.month).slice(0, 4); (yr[y] ||= { idx: [], sales: 0 }); yr[y].idx.push(Number(r.sold_index)); yr[y].sales += Number(r.sold_count || 0); }
        out.by_year_index = Object.entries(yr).map(([y, v]: any) => ({ year: y, avg_index: Math.round(v.idx.reduce((a: number, b: number) => a + b, 0) / v.idx.length), sales: v.sales, months: v.idx.length }));
      }
    }
    if (!input.type || typeNote.startsWith("all")) {
      const { data: ms } = await sb.from("market_monthly_stats").select("month_start, sales, median_sold_price").in("city", keys).gte("month_start", from).lt("month_start", thisMonth).order("month_start").limit(400);
      const yr: Record<string, number[]> = {}, sales: Record<string, number> = {};
      for (const r of ms || []) { const y = String(r.month_start).slice(0, 4); if (Number(r.median_sold_price) > 0) (yr[y] ||= []).push(Number(r.median_sold_price)); sales[y] = (sales[y] || 0) + Number(r.sales || 0); }
      const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
      const ys = Object.keys(yr).sort();
      if (ys.length) out.median_sold_price_by_year = ys.map((y) => ({ year: y, median_sold: money(med(yr[y])), sales: sales[y] || null, months: yr[y].length }));
    }
    if (!out.sold_price_index && !out.median_sold_price_by_year) return { error: `No sold history on this site for ${titleCity(slug)}.` };
    out.current_year_partial = String(new Date().getFullYear());
    return out;
  }
  if (name === "send_list") {
    const email = String(input.email || "").trim(), phone = String(input.phone || "").replace(/\D/g, "");
    if (!email.includes("@") && phone.length < 10) return { error: "Need an email or a 10-digit phone number first." };
    const ids = (Array.isArray(input.mls) ? input.mls : []).map((x: any) => String(x).replace(/[^A-Za-z0-9]/g, "")).filter(Boolean).slice(0, 10);
    if (!ids.length) return { error: "No homes to send." };
    const { data } = await sb.from("listing_rows").select(COLS).in("mls_number", ids);
    const rows = (data || []).map(brief);
    if (!rows.length) return { error: "Couldn't find those homes." };
    const base = ctx.origin.replace(/^http:\/\/localhost:\d+/, "https://" + ctx.host);
    const lines = rows.map((h: any) => `${h.address} · ${h.price} · ${h.beds} bed, ${h.baths} bath${h.area ? " · " + h.area : ""}\n${base}${h.url}`);
    let sent = false;
    if (email.includes("@") && env("RESEND_API_KEY")) {
      const dom = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a"><p>Here are the homes from your chat on ${ctx.host}:</p>` + rows.map((h: any) => `<p style="margin:0 0 12px"><a href="${base}${h.url}" style="color:#1f2933;font-weight:bold">${h.address}</a><br>${h.price} · ${h.beds} bed, ${h.baths} bath${h.area ? " · " + h.area : ""}</p>`).join("") + `<p>Reply to this email with any questions.</p></div>`;
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "content-type": "application/json" }, body: JSON.stringify({ from: `${ctx.agent === "the agent" ? ctx.host : ctx.agent} <homes@${dom}>`, to: [email], reply_to: ctx.agentEmail || undefined, subject: `Homes from your chat on ${ctx.host}`, html, text: lines.join("\n\n") }) }).catch(() => null);
      sent = sent || !!r?.ok;
    }
    if (phone.length >= 10) {
      const to = phone.length === 10 ? "+1" + phone : "+" + phone;
      const sid = env("TWILIO_ACCOUNT_SID"), tok = env("TWILIO_AUTH_TOKEN"), from = env("TWILIO_FROM_NUMBER");
      if (sid && tok && from) { const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${tok}`).toString("base64"), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ To: to, From: from, Body: ("Homes from your chat on " + ctx.host + ":\n\n" + lines.join("\n\n")).slice(0, 1500) }) }).catch(() => null); sent = sent || !!r?.ok; }
    }
    // the agent hears about it as a lead
    await fetch(`${ctx.origin}/api/intent-lead`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source: "site_chat_list", name: input.name || "", email, phone: input.phone || "", question: "Asked the chat assistant to send them these homes", message: "Sent from the chat assistant:\n\n" + lines.join("\n\n"), city: ctx.city, site_id: ctx.siteId }) }).catch(() => null);
    if (sent) (ctx.done ||= []).push(`sent the list of ${rows.length} home${rows.length === 1 ? "" : "s"} (${rows.map((h: any) => h.address).join(", ")}) to ${[email.includes("@") ? email : "", phone.length >= 10 ? input.phone : ""].filter(Boolean).join(" and ")}`);
    return sent ? { ok: true, sent_to: email || input.phone } : { error: "Couldn't send it just now." };
  }
  if (name === "request_follow_up") {
    if (!String(input.email || "").includes("@") && String(input.phone || "").replace(/\D/g, "").length < 10) return { error: "Need an email or a 10-digit phone number first." };
    const r = await fetch(`${ctx.origin}/api/intent-lead`, { method: "POST", headers: { "content-type": "application/json", host: ctx.host }, body: JSON.stringify({
      source: "site_chat_bot", name: input.name, email: input.email || "", phone: input.phone || "", question: input.question,
      message: `${input.question}\n\nFrom the chat assistant on ${ctx.host}${ctx.page ? ctx.page : ""}`, city: ctx.city, site_id: ctx.siteId }) }).catch(() => null);
    ctx.leadSent = !!r?.ok;
    if (ctx.leadSent) (ctx.done ||= []).push(`passed their question to ${ctx.agent} (${input.name}, ${input.email || input.phone})`);
    return ctx.leadSent ? { ok: true } : { error: "Couldn't send it just now." };
  }
  return { error: "Unknown tool" };
}

export async function botReply(sb: any, o: { site: any; history: { sender: string; body: string; page?: string }[]; page: string; origin: string; asAgent?: boolean; agentOnline?: boolean }): Promise<string | null> {
  const key = env("ANTHROPIC_API_KEY"); if (!key) return null;
  /* bot-city-v1: the page's city if the path starts with one (/nanaimo/...), else the site's own city (fernie.homes → fernie) */
  const seg = (String(o.page || "").split(/[?#]/)[0].split("/")[1] || "").toLowerCase().replace(/[^a-z-]/g, "");
  const segIsCity = !!seg && !!(await sb.from("listing_rows").select("mls_number").in("normalized_city", cityKeys(seg)).limit(1).then((r: any) => r.data?.length, () => 0));
  /* bot-city-v2: use the viewed home city; on bc.realestate never borrow the first city row */
  const portal = o.site.host === "bc.realestate";
  const pageMls = (String(o.page || "").match(/(?:[?&]mls=|\/listing\/)([A-Za-z0-9-]+)/i) || [])[1] || "";
  const mlsCity = !segIsCity && pageMls ? await sb.from("listing_rows").select("normalized_city").eq("mls_number", pageMls).limit(1).then((r: any) => String(r.data?.[0]?.normalized_city || "").toLowerCase().replace(/\s+/g, "-"), () => "") : "";
  const city = (segIsCity ? seg : mlsCity || (portal ? "" : String(o.site.city || ""))) || "nanaimo";
  const leadSiteId = portal ? await sb.from("sites").select("id, city").eq("domain", o.site.host).then((r: any) => String((r.data || []).find((s: any) => String(s.city || "").toLowerCase().replace(/\s+/g, "-") === city)?.id || ""), () => "") : o.site.id;
  const agent = o.site.name === "us" ? "the agent" : o.site.name;
  const ctx: any = { city, host: o.site.host, origin: o.origin, page: o.page, siteId: leadSiteId, agent, agentEmail: o.site.agentEmail || "" };
  const system = `You are the automated assistant on ${o.site.host}, a real estate website for ${agent}, a licensed REALTOR® in British Columbia. The visitor is browsing ${o.page || "the site"} (city: ${titleCity(city)}). Today is ${new Date().toISOString().slice(0, 10)}.

Rules:
- Answer ONLY from your tools (live listings, market numbers and sold-price history on this site). Never guess or invent facts like prices, fees, taxes, dates or features. If a tool doesn't have it, say so and offer to have ${agent} find out.
- Never give opinions or advice on what a home is worth, whether a price is good, what to offer, negotiating, financing or mortgages, legal or strata-document questions, inspections, or agency and representation. For those, say ${agent} can help personally and offer to pass their question along.
- To pass a question along: ask for their name and an email or phone, and say ${agent} will use it to reply about this question. Only call request_follow_up after they've given these and agreed. Then confirm it's sent.
- If asked whether you're a person: you're an automated assistant, not ${agent}.
- Be brief and friendly: 1 to 3 short sentences, or a short list of homes. Plain text, no markdown headings or bold. Canadian spelling.
- Never say you sent, saved or did something unless the tool result for it says ok. Things already done in earlier replies are marked "(Already done in this reply, confirmed: ...)": they really happened, so never correct or redo them unless the visitor asks again.
- For how the market has changed over time (since a year, rising or falling), use market_history. Give the % change and a couple of yearly figures in a sentence or two, mention the current year is partial, and link the market page from the tool, e.g. [Fernie market data](/fernie/market-intelligence). Report the numbers only; whether it's a good time to buy or sell is for the agent.
- If the page address has ?mls=<number> or /listing/<number>, the visitor is looking at that home: "this home", "it" and "this one" mean it, so call get_listing with that MLS number before answering. For a showing request, collect their name and an email or phone and use request_follow_up with the home in the question.
- Visitors look at several homes in one chat. Each of their messages is marked [viewing listing X]; "this home" always means the listing in their latest message. Just answer about that home; never apologize for or correct what you said about other homes earlier.
- Asking prices under $10,000 are data errors; ignore them.
- For "show me more", call search_listings again with the next offset. For "which areas", use area_breakdown and list each area with its count and price range.
- After showing homes, offer once to send the list to their email or phone so they have it (and ${agent} can help). If they give one, call send_list with those MLS numbers, then confirm.
- Every home you mention gets a link using its url from the tools, written exactly like [#205 4971 Songbird Pl](/nanaimo/listing/1055230). For lists, one home per line: "- [address](url) · $price · 2 bed, 2 bath · area". Never make up a url.
- Floor plans: if get_listing says floor_plan is on the listing, tell them to tap the Floorplan button. If there is none but room_map_url is given, reply in one or two sentences with that link written exactly like [room-size map](/api/room-map?mls=123), saying it shows every room drawn to its size by floor, and offer to ask Chris for a full floor plan. Never list all the rooms and sizes as text; only give a size when they ask about a specific room.`;
  /* ski-chat-topic-v1: chats opened from the Fernie Snow ski page/app stay on the app and skiing */
  const skiChat = /\/ski-conditions(\/|\?|#|$)/.test(String(o.page || ""));
  const systemTopic = skiChat ? system + `

This visitor opened the chat from Fernie Snow, the free ski-conditions app on this site (lifts, terrain, grooming, snow totals, mountain cams, forecast and powder alerts). Keep the conversation about the app and skiing Fernie:
- Treat ideas, feature requests, bug reports and compliments as feedback for ${agent}. Thank them warmly in a sentence, say ${agent} reads every message here, and ask one short follow-up if it helps (for example which restaurants, or what they'd use it for). Never say a feature has been or will be added.
- You can't look up live ski conditions; point them to the Snow, Lifts and Cams sections of the app.
- Do not bring up listings, homes, prices or the market, and don't offer to send lists, unless the visitor asks about real estate themselves. Ignore earlier real estate topics in this chat unless they return to them.` : system;
  // bot-online-v1: the agent is online and watching this chat: hand off to them here instead of collecting contact details
  const sysBase = o.agentOnline && !o.asAgent ? systemTopic + `

${agent} is online right now and can see this chat. For anything you'd hand to ${agent} (price, offers, showings, advice), say ${agent} will jump in here shortly; only ask for an email or phone if the visitor wants to be contacted later.` : systemTopic;
  // bot-draft-voice-v1: "Draft with assistant" writes the reply the agent will send as themselves
  const sys = o.asAgent ? sysBase + `

You are drafting a reply that ${agent} will review and send personally, so write in first person as ${agent} (never call yourself an assistant or mention being automated). Same data rules: numbers only from your tools. ${agent} can add their own opinion before sending.` : sysBase;
  const messages: any[] = [];
  for (const m of o.history.slice(-16)) {
    const role = m.sender === "agent" ? "user" : "assistant";
    const body = String(m.body || "").replace(/\n?⟦done: ([^⟧]*)⟧/g, "\n(Already done in this reply, confirmed: $1. Don't redo it or say otherwise.)");
    // bot-thread-v1: mark which listing the visitor was looking at when they wrote each message
    const onListing = m.sender === "agent" ? (String(m.page || "").match(/[?&]mls=([A-Za-z0-9]+)|\/listing\/([A-Za-z0-9]+)/) || []) : [];
    const lid = onListing[1] || onListing[2];
    const text = m.sender === "chris" ? `(${agent} replied personally:) ${body}` : (lid ? `[viewing listing ${lid}] ${body}` : body);
    if (messages.length && messages[messages.length - 1].role === role) messages[messages.length - 1].content += "\n" + text;
    else messages.push({ role, content: text });
  }
  if (!messages.length || messages[0].role !== "user") messages.unshift({ role: "user", content: "Hi" });
  for (let round = 0; round < 5; round++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: 1400, system: sys, tools: TOOLS, messages }) }).catch(() => null);
    const j: any = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !j) { console.error("site bot", res?.status, j?.error?.message); return null; }
    logAi({ site_id: o.site.id, kind: "site-chat-bot", model: MODEL(), usage: j.usage });
    const uses = (j.content || []).filter((c: any) => c.type === "tool_use");
    if (!uses.length || j.stop_reason !== "tool_use") {
      const out = (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
      if (!out) return null;
      // what actually happened is kept with the reply (hidden from the visitor) so later replies know it's done
      return ctx.done?.length ? `${out}\n⟦done: ${ctx.done.join("; ").replace(/[⟦⟧]/g, "")}⟧` : out;
    }
    messages.push({ role: "assistant", content: j.content });
    const results = [];
    for (const u of uses) { let out: any; try { out = await runTool(sb, u.name, u.input || {}, ctx); } catch (e: any) { out = { error: String(e?.message || e) }; } results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out).slice(0, 6000) }); }
    messages.push({ role: "user", content: results });
  }
  return null;
}
