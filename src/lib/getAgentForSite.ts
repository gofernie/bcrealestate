import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  import.meta.env.PUBLIC_SUPABASE_URL,
  import.meta.env.SUPABASE_SERVICE_ROLE_KEY
);

// agent-dedupe-v1: one page render asks for the same agent several times (nav, footer, page). Share one lookup for 3 seconds.
// Kept short on purpose: an admin save re-warms pages 5 seconds later, so they never pick up an old copy.
const recent = new Map<string, { at: number; p: Promise<any> }>();

export async function getAgentForSite(site: any) {
  const agentId = String(site?.agent_id || "").trim();

  if (!agentId) return null;

  const hit = recent.get(agentId);
  if (hit && Date.now() - hit.at < 3000) return hit.p;
  const p = (async () => {
    const { data, error } = await supabase
      .from("agents")
      .select("*")
      .eq("id", agentId)
      .maybeSingle();

    if (error) {
      console.error("Agent branding lookup failed:", error);
      recent.delete(agentId);
      return null;
    }

    return data;
  })();
  recent.set(agentId, { at: Date.now(), p });
  if (recent.size > 200) recent.delete(recent.keys().next().value as string);
  return p;
}
