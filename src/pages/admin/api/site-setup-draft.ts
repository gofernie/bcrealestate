// site-setup-v1: draft the 3 featured-area cards and the five home-type card lines from a person's answers.
// Agent sites: the agent's voice. bc.realestate: a neutral, factual voice. Facts only from the answers (+ shared area notes).
import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog"; // copy-cost-v1
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { SETUP_TYPES, AREA_QUESTIONS, cityKeys, titleCase } from "../../../lib/siteSetup";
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
  const cityName = titleCase(site.city);
  const isPortal = String(site.domain || "").replace(/^www\./, "") === "bc.realestate";

  const areasIn = (Array.isArray(b.areas) ? b.areas : []).slice(0, 3);
  const slugs = areasIn.map((a: any) => String(a.slug || ""));
  const { data: bounds } = slugs.length ? await db.from("area_boundaries").select("area_slug,area_name,intro_copy,neighbourhood_copy,seo_long").in("city", cityKeys(site.city)).in("area_slug", slugs) : { data: [] };
  const areaBlocks = areasIn.map((a: any) => {
    const bd = (bounds || []).find((x: any) => x.area_slug === a.slug);
    const ans = AREA_QUESTIONS.map(([k, q]) => [q, String(a.answers?.[k] || "").trim().slice(0, 4000)]).filter(([, v]) => v);
    return { slug: a.slug, name: bd?.area_name || titleCase(a.slug), ans, notes: [bd?.intro_copy, bd?.neighbourhood_copy, bd?.seo_long].filter(Boolean).join(" ").slice(0, 6000) };
  });
  // setup-links-v1: the city's real neighbourhoods, so each guide can name (and get linked to) at least two others
  const { data: allAreas } = await db.from("area_boundaries").select("area_slug,area_name,intro_copy").in("city", cityKeys(site.city));
  const areaList = (allAreas || []).filter((x: any) => x.area_name).map((x: any) => `- ${x.area_name}: ${String(x.intro_copy || "").replace(/\s+/g, " ").slice(0, 160)}`).join("\n");
  // write-only-answered-v1: areas and types with no answers are left alone (they keep what's already saved)
  const answeredAreas = areaBlocks.filter((a: any) => a.ans.length);
  const takes = SETUP_TYPES.map((t) => [t, String(b.types?.[t.slug] || "").trim().slice(0, 6000)] as const).filter(([, v]) => v);
  if (!answeredAreas.length && !takes.length) return json({ error: "Nothing to write yet: answer the questions for an area, or add your take on a home type." }, 400);

  const voice = isPortal
    ? "Neutral, factual third-person voice for a real estate data portal. No first person, no opinions presented as the writer's own."
    : `The voice of the local REALTOR who runs ${site.site_name || site.domain}. Natural and specific; first person only where the answers call for it, and keep the focus on the place, not the agent.`;
  const prompt = [
    `Write homepage card copy for a real estate website covering ${cityName}, British Columbia (${site.domain}). ${voice}`,
    `FACTS: use only facts in the person's answers and the area notes (setup-hybrid-v1). Add no names, distances, prices, statistics or claims that aren't there. No numbers that go out of date.`,
    `ORIGINALITY: the area notes are published elsewhere; do not reuse their wording. Build each card from the person's answers.`,
    `STYLE: plain, specific Canadian English; no hype words (nestled, boasts, vibrant, gem, haven, paradise, stunning); no em dashes.`,
    `VOICE MATTERS MOST: the person's own words are the point. Keep their phrasing, opinions and asides wherever they read well (e.g. "I can see why someone would choose to live there full time"), fixing spelling and grammar and smoothing the flow. Polish lightly: it should read like the person on a good day, not like a template. Do not flatten their take into generic marketing copy. ELABORATE A LITTLE: where a point is terse, add a short clause on why it matters to a buyer or what it's like day to day (e.g. "close to everything" can become less time in the car and easy errands). That added context must be general and safe; never add names, places, prices or facts that aren't in the answers.`,
    `NO REPEATS (setup-polish-v2): the intro and the copy appear one above the other on the same page. The intro is the headline take: the main idea and who it suits, painted broadly. The copy must not restate the intro's sentences or walk through the same list again; it goes one level deeper, giving each point its own detail, context and a practical buyer angle. Vary sentence openings and length; avoid stock patterns like "At one end... Then there are..." or "There really is something for everyone" in both places. ${isPortal ? "" : "First person is welcome where it's theirs."}`,
    `For each AREA write: "intro" (3-4 sentences, about 50-80 words, in the person's own voice; it tops the area's page and its first sentence or two also show on the home-page card, so lead with the best line), "copy": a HYBRID area guide, 5 to 7 paragraphs separated by a blank line. The person's take leads: paragraph 1 is the OVERVIEW (setup-overview-v1): it shows alone in an "Area overview" box beside the area's stats, so it is a 3 to 4 sentence snapshot of the whole place, not one detail. Say what the area is and where, what everyday life there feels like, what kind of homes it has, and who it suits, opening with the person's most vivid line about it. Logistics (shuttles, errands, fees) never lead the overview. Every point they made gets in somewhere, with their phrasing. Then build it out into a fuller guide using the area notes for what the person didn't cover: what the homes are and how they're set up, who buys there and why, how people use them (full time, seasonal, rentals), what changes with the seasons, practical things a buyer should look into, and how it compares with nearby neighbourhoods. Write the notes' facts in fresh words. Where the person and the notes disagree (for example on who lives there), the person is right and the notes' claim is left out. NEIGHBOURHOOD LINKS: name at least two OTHER neighbourhoods from the CITY NEIGHBOURHOODS list, spelled exactly as listed, where they fit naturally (a comparison, or "if you want X, look at Y"); each name becomes a link. Say about them only what the list or the answers support. Paragraphs of 2 to 4 sentences, specific, no filler or generic investment talk.`,
    takes.length ? `For each HOME TYPE listed, use everything in the person's take: "intro" (3-4 sentences, about 50-80 words, in the person's own voice: their main point, where they are, who they suit; it tops the page and its start shows on the home-page card after today's numbers, so lead with the best line and no numbers), "copy" (paragraphs separated by a blank line: what buying that type here is like, where they are, who they suit; 2 for a short take, more for a longer one, up to about 6; every point the person made gets in, nothing is padded). Keep every point the person made.` : "",
    `Return only JSON: {"areas": {"<area slug>": {"intro": "", "copy": ""}}, "types": {"<type slug>": {"intro": "", "copy": ""}}}`,
    answeredAreas.length ? `AREAS:\n` + answeredAreas.map((a: any) => `- ${a.name} (slug: ${a.slug})\n` + a.ans.map(([q, v]: any) => `  Q: ${q}\n  A: ${v}`).join("\n") + (a.notes ? `\n  Area notes (facts only, don't copy wording): ${a.notes}` : "")).join("\n") : "",
    answeredAreas.length && areaList ? `CITY NEIGHBOURHOODS (for links; facts about them come only from these lines):\n${areaList}` : "",
    takes.length ? `HOME TYPES:\n` + takes.map(([t, v]) => `- ${t.label} (slug: ${t.slug}): ${v}`).join("\n") : "",
  ].filter(Boolean).join("\n\n");

  const key = pick("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 9000, messages: [{ role: "user", content: prompt }] }),
  }).catch(() => null);
  const o: any = r ? await r.json().catch(() => ({})) : {};
  if (r?.ok) await logAi({ user: me, site_id: site.id, kind: "copy-site-setup", model: o.model, usage: o.usage });
  if (!r || !r.ok) return json({ error: o?.error?.message || "The writer did not respond. Try again." }, 502);
  const text = (o.content || []).map((c: any) => c.text || "").join("").trim();
  let draft: any = null;
  try { draft = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const m = text.match(/\{[\s\S]*\}/); try { draft = m ? JSON.parse(m[0]) : null; } catch {} }
  if (!draft || (!draft.areas && !draft.types)) return json({ error: "The draft came back in the wrong shape. Try again." }, 502);
  return json({ draft });
};
