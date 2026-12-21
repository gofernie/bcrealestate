// area-copy-check-v1: review a drafted area page before saving: score it for originality, local detail,
// usefulness to buyers and voice, flag generic/AI phrases, and suggest concrete tweaks. Advice only; never blocks Save.
import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { copyOverlap } from "../../../lib/copySimilarity";
export const prerender = false;

const pick = (k: string) => (import.meta.env as any)[k] ?? process.env[k];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  const db = createClient(pick("PUBLIC_SUPABASE_URL"), pick("SUPABASE_SERVICE_ROLE_KEY"));
  const b: any = await request.json().catch(() => ({}));
  const allowed = await allowedSiteIds(db, me);
  if (allowed && !allowed.includes(String(b.site || ""))) return json({ error: "Not your site" }, 403);
  const { data: site } = await db.from("sites").select("id,domain,site_name,city").eq("id", String(b.site || "")).maybeSingle();
  if (!site) return json({ error: "Pick a site" }, 400);
  const cityRaw = String(site.city || "").toLowerCase();
  const { data: area } = await db.from("area_boundaries").select("*").in("city", [cityRaw, cityRaw.replace(/\s+/g, "-")]).eq("area_slug", String(b.area || "")).maybeSingle();
  if (!area) return json({ error: "Pick an area" }, 400);
  const f = b.fields || {};
  const get = (k: string) => String(f[k] || "").trim().slice(0, 6000);
  const page = { intro_copy: get("intro_copy"), neighbourhood_copy: get("neighbourhood_copy"), seo_long: get("seo_long"), meta_description: get("meta_description") };
  const body = [page.intro_copy, page.neighbourhood_copy, page.seo_long].filter(Boolean).join("\n\n");
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words < 40) return json({ error: "Write or draft the page first. There isn't enough text to check yet." }, 400);
  const shared = [area.intro_copy, area.neighbourhood_copy, area.seo_long].filter(Boolean).join("\n\n");
  const overlap = shared ? Math.round(copyOverlap(body, shared) * 100) : 0;
  const cityName = cityRaw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const areaName = String(area.area_name || area.area_slug);

  const prompt = [
    `You are reviewing the copy for a real estate area page about ${areaName}, a neighbourhood in ${cityName}, British Columbia, on ${site.domain}, before the local REALTOR publishes it.`,
    `Google now rewards pages written from real local experience and demotes generic or mass-produced area copy. Judge the page by that standard: would this text be worth reading if the listings were removed, and could it only have been written by someone who knows ${areaName}?`,
    `Score each from 1 to 10:
- originality: specific to this place and this writer, not interchangeable with any other neighbourhood page
- local_detail: named streets, parks, beaches, schools, businesses, pockets, routes, real buyer types
- buyer_usefulness: helps a buyer decide: who it suits, who it doesn't, tradeoffs, what to check before buying
- voice: sounds like a real local agent talking, not marketing or AI writing
- structure: no repetition between sections, intro and meta description say something specific, paragraphs earn their place`,
    `Then give an overall score from 0 to 100 and a verdict: "Ready to publish", "Good, a few tweaks" or "Needs more local detail".`,
    `List up to 8 phrases from the page that read as generic, marketing or AI-sounding, copied exactly as they appear. Inside JSON strings use only single quotes (never double quotes) and keep each tweak under 40 words.`,
    `Split your advice in two. "questions": up to 5 short, friendly questions asking the agent for facts only they know that would make the page clearly better (e.g. 'A modest increase in price compared with which Nanaimo area?', 'What makes Camas worth the trip?', 'What is the pub called?'). Ask first about things the page hints at but leaves vague. "tweaks": up to 4 wording or structure fixes that need no new facts (repeats, vague phrases, spelling). Never invent facts, names or numbers, and never ask for prices or counts that go out of date.`, // check-questions-v1
    `Also note any spelling or grammar slips briefly in the tweaks if there are several.`,
    `Return only JSON: {"score": 0, "verdict": "", "scores": {"originality": 0, "local_detail": 0, "buyer_usefulness": 0, "voice": 0, "structure": 0}, "generic_phrases": [""], "questions": [""], "tweaks": [""], "strength": "one sentence on what the page does best"}`,
    `THE PAGE:\nHero intro: ${page.intro_copy || "(empty)"}\n\nOverview + guide:\n${page.neighbourhood_copy || "(empty)"}\n\nGuide, continued:\n${page.seo_long || "(empty)"}\n\nMeta description: ${page.meta_description || "(empty)"}`,
  ].join("\n\n");

  const key = pick("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
  }).catch(() => null);
  const o: any = r ? await r.json().catch(() => ({})) : {};
  if (r?.ok) await logAi({ user: me, site_id: site.id, kind: "copy-check", model: o.model, usage: o.usage });
  if (!r || !r.ok) return json({ error: o?.error?.message || "The reviewer did not respond. Try again." }, 502);
  const text = (o.content || []).map((c: any) => c.text || "").join("").trim();
  let review: any = null;
  try { review = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const m = text.match(/\{[\s\S]*\}/); try { review = m ? JSON.parse(m[0]) : null; } catch {} }
  if (!review) return json({ error: `The review came back in the wrong shape (${o.stop_reason || "unknown"}). Try again. Start: ${text.slice(0, 160)}` }, 502); // check-shapefix-v1
  return json({ review, overlap, words });
};