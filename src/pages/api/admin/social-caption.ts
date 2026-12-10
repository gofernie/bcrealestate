import type { APIRoute } from "astro";
import { logAi } from "../../../lib/aiLog"; // copy-cost-v1
import { createClient } from "@supabase/supabase-js";
import { getAdminUser, canEditGuide, allowedSiteIds } from "../../../lib/guideAccess";
import { getBranding, getSocialInfo, stripText } from "../../../lib/socialInfo";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  let body: any = {};
  try { body = await request.json(); } catch {}
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const allowed = await allowedSiteIds(sb, me);

  const kind = body.kind === "guide" ? "guide" : body.kind === "intent" ? "intent" : "";
  const id = String(body.id || "");
  let page: any = null;
  if (kind && id) {
    if (kind === "guide" && !(await canEditGuide(sb, me, id))) return json({ error: "Not found" }, 404);
    page = (await sb.from(kind === "guide" ? "guide_pages" : "intent_pages").select("*").eq("id", id).maybeSingle()).data;
  }
  const siteId = String(page?.site_id || body.site_id || "");
  if (allowed && siteId && !allowed.includes(siteId)) return json({ error: "Not found" }, 404);
  const brand = await getBranding(sb, siteId);
  const pageInfo = page ? await getSocialInfo(sb, kind as any, page) : null;

  let link = String(body.link || pageInfo?.url || `https://${brand.domain}/`).trim();
  try { link = new URL(link).href; } catch { link = `https://${brand.domain}/`; }
  const tag = (src: string) => { const u = new URL(link); u.searchParams.set("utm_source", src); u.searchParams.set("utm_medium", "social"); return u.href; };

  const about = stripText(String(body.about || "")).slice(0, 1500);
  const parts = !page ? [] : kind === "guide"
    ? [page.title, page.meta_description, page.neighbourhood_copy]
    : [page.hero_heading, page.card_title, page.intro_copy, page.seo_intro, page.neighbourhood_copy, page.buyer_guide_copy, page.meta_description];
  const pageText = parts.map(stripText).filter(Boolean).join("\n").slice(0, 3000);
  if (!about && !pageText) return json({ error: "Write a line or two about the post first." }, 400);
  const city = String(page?.city || body.city || "").replace(/-/g, " ");

  const prompt = `You write short social media posts for a BC real estate agent.
Use only facts found in the text below. Never invent prices, numbers, street names or neighbourhoods.
Plain, local, confident tone. No hype words (stunning, dream home, nestled, boasts). At most one emoji per post.
Do not mention any agent, REALTOR or brokerage name. That is added separately. Do not include any URL.

Return JSON only, in this shape:
{"facebook":"...","linkedin":"...","instagram":"...","hashtags":["#...", "..."]}

facebook: 2-3 short sentences. End with a reason to click through.
linkedin: 2-4 sentences, a little more market-minded.
instagram: 2-3 short sentences.
hashtags: 4-6 hashtags for the town and the topic.

Town: ${city}
What the agent wants this post to be about (follow this first):
${about || "(not given, use the page text)"}
${pageText ? `\nPage text for facts:\n${pageText}` : ""}`;

  const key = import.meta.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
  const model = import.meta.env.COPY_MODEL || process.env.COPY_MODEL || "claude-sonnet-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": String(key || ""), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 1200, messages: [{ role: "user", content: prompt }] }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (res.ok) await logAi({ user: me, site_id: siteId || null, kind: "copy-social", model: data.model || model, usage: data.usage });
  if (!res.ok) return json({ error: `AI error ${res.status}` }, 502);
  const out = (data.content || []).map((c: any) => c.text || "").join("");
  let parsed: any = {};
  try { parsed = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)); } catch { return json({ error: "Couldn't read the AI reply. Try again." }, 502); }

  const tags = (Array.isArray(parsed.hashtags) ? parsed.hashtags : []).map((t: string) => "#" + String(t).replace(/^#+/, "").replace(/\s+/g, "")).filter((t: string) => t.length > 1).join(" ");
  return json({
    facebook: `${String(parsed.facebook || "").trim()}\n\n${tag("facebook")}\n\n${brand.agentLine}`,
    linkedin: `${String(parsed.linkedin || "").trim()}\n\n${tag("linkedin")}\n\n${brand.agentLine}`,
    instagram: `${String(parsed.instagram || "").trim()}\n\nLink in bio.\n${brand.agentLine}${tags ? `\n\n${tags}` : ""}`,
  });
};