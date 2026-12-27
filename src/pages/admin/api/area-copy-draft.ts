// area-copy-draft-v1: draft a site's own version of an area page from a person's answers (human facts + AI writing).
// Agent sites get the agent's voice; bc.realestate gets a neutral, factual voice. Either way the facts come from the
// answers and the shared copy only, nothing invented, and the wording is fresh (not a rewrite of the shared copy).
import { mixOf, mixRules, NOT_A_BROCHURE, AI_ADDED_KEY, cleanList, listingPatterns } from "../../../lib/aiMix"; // ai-mix-v1
import { INTRO_BRIEF } from "../../../lib/introBrief"; // intro-brief-v1
import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog"; // copy-cost-v1
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { copyOverlap } from "../../../lib/copySimilarity";
import { AREA_COPY_QUESTIONS } from "../../../lib/areaCopyQuestions";
export const prerender = false;

const pick = (k: string) => (import.meta.env as any)[k] ?? process.env[k];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });

const QUESTIONS = AREA_COPY_QUESTIONS;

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
  const answers: Record<string, string> = {};
  for (const [k] of QUESTIONS) { const v = String(b.answers?.[k] || "").trim().slice(0, 4000); if (v) answers[k] = v; }
  if (Object.keys(answers).length < 2) return json({ error: "Answer at least two questions. Your answers are what make the page original." }, 400);

  const isPortal = String(site.domain || "").replace(/^www\./, "") === "bc.realestate";
  const cityName = cityRaw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const areaName = String(area.area_name || area.area_slug);
  const shared = [area.intro_copy, area.neighbourhood_copy, area.seo_long].filter(Boolean).join("\n\n");
  const voice = isPortal
    ? "Write in the voice of Chris Crump, a REALTOR with 15 years selling on Vancouver Island and in the Kootenays, who writes these area pages himself. Use first person where it comes from the answers (\"buyers I work with often...\", \"I'd check...\"), keep his plain, direct way of talking, and keep honest downsides as he said them. Stay about the area, not about Chris. No marketing phrases, no filler like \"nestled\", \"vibrant\" or \"something for everyone\", and nothing that isn't in the answers or the shared notes." // first-person-portal-v1
    : `Write in the voice of the local REALTOR who runs ${site.site_name || site.domain}. First person is fine where it comes from the answers ("buyers I work with often…"), but keep it about the area, not the agent, and don't overdo it.`;
  const mix = mixOf(b.mix), patterns = mix === "mix" ? await listingPatterns(cityRaw, { area: areaName.toLowerCase(), polygon_geojson: area.polygon_geojson, slug: `${area.area_slug}-homes` }) : ""; // ai-mix-v1
  const prompt = [
    `Write the copy for an area page about ${areaName}, a neighbourhood in ${cityName}, British Columbia, on ${site.domain}.`,
    voice,
    mixRules(mix), `No numbers that go out of date (prices, counts).`,
    NOT_A_BROCHURE,
    `KEEP EVERY SPECIFIC: every proper name in the answers (businesses, restaurants, cafes, beaches, parks, streets, schools, roads) must appear in the page by name, with what the person said about it. Never replace a name with a generic phrase like 'good restaurants' or 'local cafes'.`,
    `NO REPEATS: each section has its own job. Intro = the full first impression: the strongest specifics, told once. It may name something the guide later explains in detail, but never in the same words. Overview = what the place is like day to day. Guide = who buys, the homes, what to check, local knowledge. Say each point once in the whole page; never restate to fill space. Do not add vague closing lines like 'a local secret' unless the answer gives the actual detail.`, // keep-names-v1
    `ORIGINALITY: the background notes are published elsewhere. Do not reuse their sentences or phrasing; build the page around the person's answers, which are the original part.`,
    `STYLE: plain, specific Canadian English, short sentences, no hype words (nestled, boasts, vibrant, gem, haven, paradise), no em dashes. Inside the JSON strings never use double quotes; use single quotes if you need to quote something.`,
    `Return only JSON, no other text: {"intro_copy": "${INTRO_BRIEF}", "neighbourhood_copy": "3 paragraphs separated by a blank line; paragraph 1 is a 3-4 sentence overview that stands alone", "seo_long": "${mix === "mix" ? "3-5 more paragraphs separated by a blank line: who it suits and who it doesn't, the homes, the trade-offs, and what to check before buying" : "2-3 more paragraphs separated by a blank line, including what to check before buying if the answers cover it"}", "meta_description": "about 150 characters", "seo_heading": "${areaName} Area Guide", ${AI_ADDED_KEY}}`,
    `THE PERSON'S ANSWERS:\n${QUESTIONS.filter(([k]) => answers[k]).map(([k, q]) => `- ${q}\n  ${answers[k]}`).join("\n")}`,
    patterns,
    shared ? `BACKGROUND NOTES (facts only, do not copy wording):\n${shared}` : "",
  ].filter(Boolean).join("\n\n");

  const key = pick("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 5000, messages: [{ role: "user", content: prompt }] }),
  }).catch(() => null);
  const o: any = r ? await r.json().catch(() => ({})) : {};
  if (r?.ok) await logAi({ user: me, site_id: site.id, kind: "copy-area", model: o.model, usage: o.usage });
  if (!r || !r.ok) return json({ error: o?.error?.message || "The writer did not respond. Try again." }, 502);
  const text = (o.content || []).map((c: any) => c.text || "").join("").trim();
  let draft: any = null;
  try { draft = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const m = text.match(/\{[\s\S]*\}/); try { draft = m ? JSON.parse(m[0]) : null; } catch {} }
  if (!draft) return json({ error: `The draft came back in the wrong shape (${o.stop_reason || "unknown"}). Try again. Start: ${text.slice(0, 160)}` }, 502); // draft-shapefix-v1
  const ai_added = cleanList(draft.ai_added); delete draft.ai_added;
  const all = [draft.intro_copy, draft.neighbourhood_copy, draft.seo_long].filter(Boolean).join("\n\n");
  return json({ draft, ai_added, overlap: Math.round(copyOverlap(all, shared) * 100) });
};
