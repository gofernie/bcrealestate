// area-copy-check-v1: review drafted copy before saving: score it for originality, local detail, usefulness to buyers
// and voice, flag generic/AI phrases, ask the agent for missing facts and suggest wording fixes. Advice only; never blocks Save.
// check-intent-v1: also reviews intent/type pages (kind: "intent", id) from the intent-page editor.
import { INTRO_MIN_WORDS } from "../../../lib/introBrief"; // intro-brief-v1
import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { copyOverlap } from "../../../lib/copySimilarity";
export const prerender = false;

const pick = (k: string) => (import.meta.env as any)[k] ?? process.env[k];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const title = (s: string) => String(s || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  const db = createClient(pick("PUBLIC_SUPABASE_URL"), pick("SUPABASE_SERVICE_ROLE_KEY"));
  const b: any = await request.json().catch(() => ({}));
  const allowed = await allowedSiteIds(db, me);
  const f = b.fields || {};
  const get = (k: string) => String(f[k] || "").trim().slice(0, 8000);

  let site: any = null, subject = "", focus = "", shared = "", sections: [string, string][] = [];
  if (b.kind === "intent") {
    const { data: ip } = await db.from("intent_pages").select("id,site_id,city,slug,hero_heading,seo_intro,seo_body,seo_long").eq("id", String(b.id || "")).maybeSingle();
    if (!ip) return json({ error: "Page not found" }, 404);
    if (allowed && !allowed.includes(String(ip.site_id || ""))) return json({ error: "Not your site" }, 403);
    ({ data: site } = ip.site_id ? await db.from("sites").select("id,domain,site_name,city").eq("id", ip.site_id).maybeSingle() : { data: null } as any);
    const cityName = title(ip.city);
    const heading = String(get("hero_heading") || ip.hero_heading || title(ip.slug)).replace(/\|/g, " ");
    subject = `a real estate search page titled "${heading.replace(/"/g, "'")}" in ${cityName}, British Columbia`;
    focus = `someone who really knows this kind of property in ${cityName}`;
    const auto = [ip.seo_intro, ip.seo_body, ip.seo_long].filter(Boolean).join("\n\n");
    sections = [["Hero intro", get("intro_copy")], ["What buyers should know", get("neighbourhood_copy")], ["Buyer's guide", get("buyer_guide_copy")], ["Meta description", get("meta_description")]];
    if (auto && !b.skip_auto) sections.push(["Auto-written market guide also shown on the page (not editable here; judge it too)", auto.slice(0, 4000)]);
  } else {
    if (allowed && !allowed.includes(String(b.site || ""))) return json({ error: "Not your site" }, 403);
    ({ data: site } = await db.from("sites").select("id,domain,site_name,city").eq("id", String(b.site || "")).maybeSingle());
    if (!site) return json({ error: "Pick a site" }, 400);
    const cityRaw = String(site.city || "").toLowerCase();
    const { data: area } = await db.from("area_boundaries").select("*").in("city", [cityRaw, cityRaw.replace(/\s+/g, "-")]).eq("area_slug", String(b.area || "")).maybeSingle();
    if (!area) return json({ error: "Pick an area" }, 400);
    const areaName = String(area.area_name || area.area_slug);
    subject = `a real estate area page about ${areaName}, a neighbourhood in ${title(cityRaw)}, British Columbia`;
    focus = `someone who knows ${areaName}`;
    shared = [area.intro_copy, area.neighbourhood_copy, area.seo_long].filter(Boolean).join("\n\n");
    sections = [["Hero intro", get("intro_copy")], ["Overview + guide", get("neighbourhood_copy")], ["Guide, continued", get("seo_long")], ["Meta description", get("meta_description")]];
  }

  const body = sections.filter(([n]) => !/^Meta|^Auto-written/.test(n)).map(([, v]) => v).filter(Boolean).join("\n\n");
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words < 40) return json({ error: "Write or draft the page first. There isn't enough text to check yet." }, 400);
  const overlap = shared ? Math.round(copyOverlap(body, shared) * 100) : 0;

  const prompt = [
    `You are reviewing the copy for ${subject}, on ${site?.domain || "bc.realestate"}, before the local REALTOR publishes it.`,
    `Google now rewards pages written from real local experience and demotes generic or mass-produced real estate copy. Judge the page by that standard: would this text be worth reading if the listings were removed, and could it only have been written by ${focus}?`,
    `Score each from 1 to 10:
- originality: specific to this place and this writer, not interchangeable with any other page
- local_detail: named streets, neighbourhoods, buildings, parks, schools, businesses, routes, real buyer types
- buyer_usefulness: helps a buyer decide: who it suits, who it doesn't, tradeoffs, what to check before buying
- voice: sounds like a real local agent talking, not marketing or AI writing
- structure: no repetition between sections, the hero intro gives a full, specific first impression (under ${INTRO_MIN_WORDS} words is thin), the meta description says something specific, paragraphs earn their place`,
    `Then give an overall score from 0 to 100 and a verdict: "Ready to publish", "Good, a few tweaks" or "Needs more local detail".`,
    `List up to 8 phrases from the page that read as generic, marketing or AI-sounding, copied exactly as they appear. Inside JSON strings use only single quotes (never double quotes) and keep each item under 40 words.`,
    `Split your advice in two. "questions": up to 5 short, friendly questions asking the agent for facts only they know that would make the page clearly better (e.g. 'A modest increase in price compared with which area?', 'Which buildings would you steer a first-time buyer to?'). Ask first about things the page hints at but leaves vague. "tweaks": up to 4 wording or structure fixes that need no new facts (repeats, vague phrases, spelling). Never invent facts, names or numbers, and never ask for prices or counts that go out of date.`, // check-questions-v1
    `Return only JSON: {"score": 0, "verdict": "", "scores": {"originality": 0, "local_detail": 0, "buyer_usefulness": 0, "voice": 0, "structure": 0}, "generic_phrases": [""], "questions": [""], "tweaks": [""], "strength": "one sentence on what the page does best"}`,
    `THE PAGE:\n` + sections.map(([n, v]) => `${n}:\n${v || "(empty)"}`).join("\n\n"),
  ].join("\n\n");

  const key = pick("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
  }).catch(() => null);
  const o: any = r ? await r.json().catch(() => ({})) : {};
  if (r?.ok) await logAi({ user: me, site_id: site?.id || null, kind: "copy-check", model: o.model, usage: o.usage });
  if (!r || !r.ok) return json({ error: o?.error?.message || "The reviewer did not respond. Try again." }, 502);
  const text = (o.content || []).map((c: any) => c.text || "").join("").trim();
  let review: any = null;
  try { review = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const m = text.match(/\{[\s\S]*\}/); try { review = m ? JSON.parse(m[0]) : null; } catch {} }
  if (!review) return json({ error: `The review came back in the wrong shape (${o.stop_reason || "unknown"}). Try again. Start: ${text.slice(0, 160)}` }, 502); // check-shapefix-v1
  return json({ review, overlap, words });
};