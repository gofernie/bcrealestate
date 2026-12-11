// host-look-v1: the agent's drawn host in listing pictures (hair, colour, beard, glasses, smile), stored on agents.host_look
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
function clean(raw: any) {
  return {
    figure: pick(raw?.figure, ["man", "woman"] as const, "man"),
    hair: pick(raw?.hair, ["bald", "short", "long", "curly"] as const, "short"),
    hairColor: /^#[0-9a-f]{6}$/i.test(String(raw?.hairColor || "")) ? String(raw.hairColor) : "#3b2f2a",
    beard: pick(raw?.beard, ["none", "stubble", "full"] as const, "none"),
    glasses: raw?.glasses === true,
    smile: pick(raw?.smile, ["smile", "grin"] as const, "smile"),
  };
}

async function agentIdFor(siteId: string) {
  const { data } = await supabase.from("sites").select("agent_id").eq("id", siteId).maybeSingle();
  return String(data?.agent_id || "").trim();
}

export const GET: APIRoute = async ({ url }) => {
  const siteId = String(url.searchParams.get("siteId") || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const agentId = await agentIdFor(siteId);
  if (!agentId) return json({ ok: true, look: null, noAgent: true });
  const { data, error } = await supabase.from("agents").select("host_look").eq("id", agentId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, look: data?.host_look || null });
};

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const agentId = await agentIdFor(siteId);
  if (!agentId) return json({ ok: false, error: "This site has no agent linked." }, 400);
  const look = clean(body?.look);
  const { error } = await supabase.from("agents").update({ host_look: look }).eq("id", agentId);
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, look });
};
