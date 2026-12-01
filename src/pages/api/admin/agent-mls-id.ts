// agent-mls-id-v1: the solo agent's board ID for listings + recent sales; suggests one from the agent's email
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { agentIdFromEmail } from "../../../lib/team";

export const prerender = false;

const supabase = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export const GET: APIRoute = async ({ url }) => {
  const siteId = String(url.searchParams.get("siteId") || "").trim();
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { data: site, error } = await supabase.from("sites").select("agent_mls_id, agent_id").eq("id", siteId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  const id = String(site?.agent_mls_id || "").trim();
  let suggested = "";
  if (!id && site?.agent_id) {
    const { data: agent } = await supabase.from("agents").select("email").eq("id", site.agent_id).maybeSingle();
    suggested = await agentIdFromEmail(supabase, String(agent?.email || "")).catch(() => "");
  }
  return json({ ok: true, id, suggested });
};

export const POST: APIRoute = async ({ request, url }) => {
  const body: any = await request.json().catch(() => ({}));
  const siteId = String(body?.siteId || url.searchParams.get("siteId") || "").trim();
  const id = String(body?.id || "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 20);
  if (!siteId) return json({ ok: false, error: "Missing site id." }, 400);
  const { error } = await supabase.from("sites").update({ agent_mls_id: id || null }).eq("id", siteId);
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true, id });
};