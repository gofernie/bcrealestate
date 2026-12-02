import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
import { logAi } from "../../../lib/aiLog";
export const prerender = false;

// section-kit-v1: draft email/post copy from a market section's on-screen text plus the agent's own notes. No invented numbers.
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const POST: APIRoute = async ({ request, cookies }) => {
  const me = await getAdminUser(cookies);
  if (!me) return json({ error: "Not signed in" }, 401);
  let b: any = {}; try { b = await request.json(); } catch {}
  const s = (x: unknown, n = 1500) => String(x || "").trim().slice(0, n);
  const facts = s(b.facts, 3000), title = s(b.title, 120), city = s(b.city, 60);
  if (!facts) return json({ error: "Nothing to work from" }, 400);
  const v = b.voice || {};
  const prompt = `You write short market updates for a BC real estate agent, from a section of their market page.
Use ONLY numbers and facts that appear in the section text below. Never invent or round in a misleading way. Plain, local, confident tone, no hype words.
The agent's own notes come first in spirit: if given, the copy should support what they've noticed, without overstating it.
Don't mention the agent's name, brokerage or any URL.

Return JSON only: {"subject":"...","lead":"...","caption":"...","pageTitle":"..."}
subject: email subject, under 70 characters, specific to the numbers.
lead: 2-3 sentences for the email that explain what the section shows, with the 1-3 most useful numbers.
caption: 2-3 short sentences for an Instagram/Facebook post, ending with "Link in bio."
pageTitle: a title for a short market note page, under 70 characters.

Town: ${city}
Section: ${title}
Section text:
${facts}

Agent's notes:
noticed: ${s(v.obs)}
why: ${s(v.why)}
example: ${s(v.example)}
advice: ${s(v.advice)}`;
  const key = import.meta.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
  const model = import.meta.env.COPY_MODEL || process.env.COPY_MODEL || "claude-sonnet-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": String(key || ""), "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model, max_tokens: 900, messages: [{ role: "user", content: prompt }] }) });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: `AI error ${res.status}` }, 502);
  logAi({ user: me.user, site_id: s(b.site_id) || null, kind: "section-draft", model, usage: data.usage });
  const out = (data.content || []).map((c: any) => c.text || "").join("");
  try { return json(JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1))); } catch { return json({ error: "Couldn't read the AI reply. Try again." }, 502); }
};
