// site-chat-bot-v1: the automated assistant on public sites, used when nobody is online to chat.
// Answers ONLY from the site's own data (listings, market numbers). Anything about value, offers, financing, legal or
// agency goes to the agent: it collects contact details (with consent) and sends a lead through /api/intent-lead.
import { env } from "./demoChat";
import { logAi } from "./aiLog";

const MODEL = () => env("SITE_BOT_MODEL") || "claude-haiku-5-5";
const money = (v: any) => (Number(v) > 0 ? "$" + Math.round(Number(v)).toLocaleString("en-CA") : "");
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
  { name: "get_listing", description: "Full facts for one listing by MLS number or street address (taxes, strata fees, lot, year built, open house, description).",
    input_schema: { type: "object", properties: { mls: { type: "string" }, address: { type: "string" } } } },
  { name: "market_snapshot", description: "Live numbers for a city (and optional home type): how many for sale, median and range of asking prices.",
    input_schema: { type: "object", properties: { city: { type: "string" }, type: { type: "string" } }, required: ["city"] } },
  { name: "send_list", description: "Email or text the visitor a list of homes from this chat (with links). Only call after they've given an email or phone and asked for it. Also lets the agent know.",
    input_schema: { type: "object", properties: { email: { type: "string" }, phone: { type: "string" }, name: { type: "string" }, mls: { type: "array", items: { type: "string" }, description: "MLS numbers of the homes to send" } }, required: ["mls"] } },
  { name: "request_follow_up", description: "Send the visitor's question to the agent so they follow up personally. Only call after the visitor has given their name and an email or phone AND agreed to be contacted.",
    input_schema: { type: "object", properties: { name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, question: { type: "string", description: "what they want help with, in a sentence or two" } }, required: ["name", "question"] } },
];

const COLS = "mls_number, address, price, beds, baths, sqft, normalized_type, normalized_area, normalized_city, year_built, lot_size_sqft, lot_size_acres, waterfront, status";
const brief = (r: any) => ({ mls: r.mls_number, url: `/${String(r.normalized_city || "").toLowerCase().replace(/\s+/g, "-")}/listing/${encodeURIComponent(String(r.mls_number || ""))}`, address: String(r.address || "").split(",")[0], price: money(r.price), beds: r.beds, baths: r.baths, sqft: r.sqft, type: r.normalized_type, area: r.normalized_area, city: titleCity(String(r.normalized_city || "")) });

async function runTool(sb: any, name: string, input: any, ctx: any): Promise<any> {
  if (name === "search_listings") {
    let q = sb.from("listing_rows").select(COLS).eq("status", "A").eq("normalized_city", String(input.city || ctx.city).toLowerCase().replace(/\s+/g, "-")).gt("price", 10000);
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
    let q = sb.from("listing_rows").select("price, normalized_area").eq("status", "A").eq("normalized_city", String(input.city || ctx.city).toLowerCase().replace(/\s+/g, "-")).gt("price", 10000).limit(3000);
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
    let q = sb.from("listing_rows").select(COLS + ", description, listed_at, building_name, raw");
    if (input.mls) q = q.eq("mls_number", String(input.mls).replace(/[^A-Za-z0-9]/g, ""));
    else if (input.address) q = q.ilike("address", `%${String(input.address).slice(0, 60)}%`);
    else return { error: "Need an MLS number or address." };
    const { data } = await q.limit(1);
    const r = data?.[0]; if (!r) return { error: "Not found on this site." };
    const raw = r.raw || {};
    return { ...brief(r), status: r.status === "A" ? "for sale" : "not currently for sale", year_built: r.year_built, lot: r.lot_size_acres ? r.lot_size_acres + " acres" : r.lot_size_sqft ? r.lot_size_sqft + " sq ft" : null,
      building: r.building_name || null, waterfront: !!r.waterfront, listed: r.listed_at ? String(r.listed_at).slice(0, 10) : null,
      taxes: raw?.taxes || null, strata_fees: raw?.condominium?.fees || null, open_house: raw?.openHouse || null,
      details: JSON.stringify(raw?.details || {}).slice(0, 1500), description: String(r.description || "").slice(0, 1500) };
  }
  if (name === "market_snapshot") {
    let q = sb.from("listing_rows").select("price").eq("status", "A").eq("normalized_city", String(input.city || ctx.city).toLowerCase().replace(/\s+/g, "-")).gt("price", 10000).limit(3000);
    if (input.type) q = q.ilike("normalized_type", `%${String(input.type).toLowerCase()}%`);
    const { data } = await q;
    const ps = (data || []).map((x: any) => Number(x.price)).sort((a: number, b: number) => a - b);
    if (!ps.length) return { error: "No live listings found for that." };
    return { for_sale: ps.length, median_asking: money(ps[Math.floor(ps.length / 2)]), lowest: money(ps[0]), highest: money(ps[ps.length - 1]) };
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

export async function botReply(sb: any, o: { site: any; history: { sender: string; body: string }[]; page: string; origin: string }): Promise<string | null> {
  const key = env("ANTHROPIC_API_KEY"); if (!key) return null;
  const city = (String(o.page || "").split("/")[1] || "nanaimo").toLowerCase().replace(/[^a-z-]/g, "") || "nanaimo";
  const agent = o.site.name === "us" ? "the agent" : o.site.name;
  const ctx: any = { city, host: o.site.host, origin: o.origin, page: o.page, siteId: o.site.id, agent, agentEmail: o.site.agentEmail || "" };
  const system = `You are the automated assistant on ${o.site.host}, a real estate website for ${agent}, a licensed REALTOR® in British Columbia. The visitor is browsing ${o.page || "the site"} (city: ${titleCity(city)}). Today is ${new Date().toISOString().slice(0, 10)}.

Rules:
- Answer ONLY from your tools (live listings and market numbers on this site). Never guess or invent facts like prices, fees, taxes, dates or features. If a tool doesn't have it, say so and offer to have ${agent} find out.
- Never give opinions or advice on what a home is worth, whether a price is good, what to offer, negotiating, financing or mortgages, legal or strata-document questions, inspections, or agency and representation. For those, say ${agent} can help personally and offer to pass their question along.
- To pass a question along: ask for their name and an email or phone, and say ${agent} will use it to reply about this question. Only call request_follow_up after they've given these and agreed. Then confirm it's sent.
- If asked whether you're a person: you're an automated assistant, not ${agent}.
- Be brief and friendly: 1 to 3 short sentences, or a short list of homes. Plain text, no markdown headings or bold. Canadian spelling.
- Never say you sent, saved or did something unless the tool result for it says ok. Things already done in earlier replies are marked "(Already done in this reply, confirmed: ...)": they really happened, so never correct or redo them unless the visitor asks again.
- Asking prices under $10,000 are data errors; ignore them.
- For "show me more", call search_listings again with the next offset. For "which areas", use area_breakdown and list each area with its count and price range.
- After showing homes, offer once to send the list to their email or phone so they have it (and ${agent} can help). If they give one, call send_list with those MLS numbers, then confirm.
- Every home you mention gets a link using its url from the tools, written exactly like [#205 4971 Songbird Pl](/nanaimo/listing/1055230). For lists, one home per line: "- [address](url) · $price · 2 bed, 2 bath · area". Never make up a url.`;
  const messages: any[] = [];
  for (const m of o.history.slice(-16)) {
    const role = m.sender === "agent" ? "user" : "assistant";
    const body = String(m.body || "").replace(/\n?⟦done: ([^⟧]*)⟧/g, "\n(Already done in this reply, confirmed: $1. Don't redo it or say otherwise.)");
    const text = m.sender === "chris" ? `(${agent} replied personally:) ${body}` : body;
    if (messages.length && messages[messages.length - 1].role === role) messages[messages.length - 1].content += "\n" + text;
    else messages.push({ role, content: text });
  }
  if (!messages.length || messages[0].role !== "user") messages.unshift({ role: "user", content: "Hi" });
  for (let round = 0; round < 5; round++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: 1400, system, tools: TOOLS, messages }) }).catch(() => null);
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
