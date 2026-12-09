// site-setup-v1: draft the 3 featured-area cards and the five home-type card lines from a person's answers.
// Agent sites: the agent's voice. bc.realestate: a neutral, factual voice. Facts only from the answers (+ shared area notes).
import type { APIRoute } from "astro";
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
  const { data: bounds } = slugs.length ? await db.from("area_boundaries").select("area_slug,area_name,intro_copy,neighbourhood_copy").in("city", cityKeys(site.city)).in("area_slug", slugs) : { data: [] };
  const areaBlocks = areasIn.map((a: any) => {
    const bd = (bounds || []).find((x: any) => x.area_slug === a.slug);
    const ans = AREA_QUESTIONS.map(([k, q]) => [q, String(a.answers?.[k] || "").trim().slice(0, 1200)]).filter(([, v]) => v);
    return { slug: a.slug, name: bd?.area_name || titleCase(a.slug), ans, notes: [bd?.intro_copy, bd?.neighbourhood_copy].filter(Boolean).join(" ").slice(0, 1500) };
  });
  const missing = areaBlocks.filter((a: any) => !a.ans.length).map((a: any) => a.name);
  if (missing.length) return json({ error: `Answer at least one question for ${missing.join(", ")}. Your answers are what make the cards original.` }, 400);
  const takes = SETUP_TYPES.map((t) => [t, String(b.types?.[t.slug] || "").trim().slice(0, 2000)] as const).filter(([, v]) => v);

  const voice = isPortal
    ? "Neutral, factual third-person voice for a real estate data portal. No first person, no opinions presented as the writer's own."
    : `The voice of the local REALTOR who runs ${site.site_name || site.domain}. Natural and specific; first person only where the answers call for it, and keep the focus on the place, not the agent.`;
  const prompt = [
    `Write homepage card copy for a real estate website covering ${cityName}, British Columbia (${site.domain}). ${voice}`,
    `FACTS: use only facts in the person's answers and the area notes. Add no names, distances, prices, statistics or claims that aren't there. No numbers that go out of date.`,
    `ORIGINALITY: the area notes are published elsewhere; do not reuse their wording. Build each card from the person's answers.`,
    `STYLE: plain, specific Canadian English; no hype words (nestled, boasts, vibrant, gem, haven, paradise, stunning); no em dashes.`,
    `For each AREA write: "card" (one sentence, at most 110 characters, shown under the area name on the homepage), "intro" (2-3 sentences, about 40-60 words, for the top of that area's page), "copy" (2 short paragraphs separated by a blank line about living there and who it suits).`,
    takes.length ? `For each HOME TYPE listed, use everything in the person's take: "card" (one sentence, at most 110 characters, for the homepage card; today's count and median are shown before it, so don't repeat numbers), "intro" (2-3 sentences, about 40-60 words, for the top of that type's page: where they are and who they suit), "copy" (2 short paragraphs separated by a blank line: what buying that type here is like, where they are, who they suit). Keep every point the person made.` : "",
    `Return only JSON: {"areas": {"<area slug>": {"card": "", "intro": "", "copy": ""}}, "types": {"<type slug>": {"card": "", "intro": "", "copy": ""}}}`,
    `AREAS:\n` + areaBlocks.map((a: any) => `- ${a.name} (slug: ${a.slug})\n` + a.ans.map(([q, v]: any) => `  Q: ${q}\n  A: ${v}`).join("\n") + (a.notes ? `\n  Area notes (facts only, don't copy wording): ${a.notes}` : "")).join("\n"),
    takes.length ? `HOME TYPES:\n` + takes.map(([t, v]) => `- ${t.label} (slug: ${t.slug}): ${v}`).join("\n") : "",
  ].filter(Boolean).join("\n\n");

  const key = pick("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "No ANTHROPIC_API_KEY set" }, 500);
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: pick("GUIDE_MODEL") || "claude-sonnet-5-5", max_tokens: 2500, messages: [{ role: "user", content: prompt }] }),
  }).catch(() => null);
  const o: any = r ? await r.json().catch(() => ({})) : {};
  if (!r || !r.ok) return json({ error: o?.error?.message || "The writer did not respond. Try again." }, 502);
  const text = (o.content || []).map((c: any) => c.text || "").join("").trim();
  let draft: any = null;
  try { draft = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { const m = text.match(/\{[\s\S]*\}/); try { draft = m ? JSON.parse(m[0]) : null; } catch {} }
  if (!draft?.areas) return json({ error: "The draft came back in the wrong shape. Try again." }, 502);
  return json({ draft });
};
