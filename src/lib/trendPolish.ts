// trend-voice-v2: polish an agent's rough answers (typos, grammar, flow) without changing what they said.
import { logAi } from "./aiLog";
export type Voice = { obs: string; why: string; example: string; advice: string };
const KEYS: (keyof Voice)[] = ["obs", "why", "example", "advice"];

export async function polishVoice(v: Voice, ctx: { topic: string; city: string; user?: any; siteId?: string; mode?: "trend" | "listing" }): Promise<Voice | { error: string }> {
  const given = KEYS.filter((k) => v[k]);
  if (!given.length) return { error: "Answer at least the first question." };
  const L = ctx.mode === "listing"
    ? { what: "a home they are marketing. They will appear in an email to their clients and in social posts", obs: "what they love about this home", why: "who it's perfect for", example: "a neighbourhood tip", advice: "showing or open house details", extra: "- Never add features, measurements, prices or claims about the home that they didn't write. Avoid wording that could break advertising rules (no guarantees, no \"best\", no claims about schools or safety)." }
    : { what: "local market data. They will appear in a market note on their website and in an email to their clients", obs: "what they've noticed", why: "why they think that is", example: "from their own work", advice: "for buyers or sellers now", extra: "" };
  const prompt = `You are editing a BC real estate agent's own notes about ${L.what}.

Fix spelling, grammar, capitalisation and flow so each answer reads like a confident, friendly local agent wrote it. Keep it in the agent's first person ("I", "I've noticed").
Rules:
- Keep the agent's meaning and opinions exactly. Do not add new claims, facts, numbers, places, examples or reasons they didn't give.
- Keep each answer about the same length (at most two sentences more polish, never padding). Plain words, no hype (stunning, nestled, boasts, hot market).
- Don't mention the agent's name, brokerage or any URL.
${L.extra}
- Leave a field as "" if it was empty.

Context: ${ctx.mode === "listing" ? `the home is ${ctx.topic}` : `the data is the ${ctx.topic} index for ${ctx.city}`}.

Return JSON only: {"obs":"...","why":"...","example":"...","advice":"..."}

obs (${L.obs}): ${JSON.stringify(v.obs)}
why (${L.why}): ${JSON.stringify(v.why)}
example (${L.example}): ${JSON.stringify(v.example)}
advice (${L.advice}): ${JSON.stringify(v.advice)}`;

  const key = import.meta.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
  const model = import.meta.env.COPY_MODEL || process.env.COPY_MODEL || "claude-sonnet-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": String(key || ""), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 900, messages: [{ role: "user", content: prompt }] }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) return { error: `AI error ${res.status}` };
  logAi({ user: ctx.user, site_id: ctx.siteId || null, kind: ctx.mode === "listing" ? "listing-voice" : "trend-voice", model, usage: data.usage });
  const out = (data.content || []).map((c: any) => c.text || "").join("");
  let p: any = {};
  try { p = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)); } catch { return { error: "Couldn't read the AI reply. Try again." }; }
  const r = {} as Voice;
  for (const k of KEYS) r[k] = v[k] ? String(p[k] || v[k]).trim().slice(0, 1500) : "";
  return r;
}
