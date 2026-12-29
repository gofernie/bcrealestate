// public-sites-v1: which name.bc.realestate addresses are open to everyone (sites.is_public, set at /admin/live-sites).
// Anything not marked public is a private demo. If the database can't be reached, the last known answer is kept.
export const PUBLIC_MEMO_MS = 20_000;
let memo: { at: number; hosts: Set<string> } | null = null;
let pending: Promise<Set<string>> | null = null;

async function load(): Promise<Set<string>> {
  const key = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${import.meta.env.PUBLIC_SUPABASE_URL}/rest/v1/sites?select=domain&is_public=is.true`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (r.status === 400) return new Set(); // the is_public column isn't there yet, so nothing is public
  if (!r.ok) throw new Error("status " + r.status);
  const rows: any[] = await r.json();
  return new Set(rows.map((s) => String(s?.domain || "").trim().toLowerCase().replace(/^www\./, "")).filter(Boolean));
}

/** true = open, false = private demo, null = can't tell right now (database unreachable and nothing remembered). */
export async function isPublicSite(host: string): Promise<boolean | null> {
  if (!memo || Date.now() - memo.at > PUBLIC_MEMO_MS) {
    try { memo = { at: Date.now(), hosts: await (pending ||= load().finally(() => { pending = null; })) }; }
    catch (e) { console.error("public site lookup failed", e); if (!memo) return null; }
  }
  return memo!.hosts.has(host);
}
export const forgetPublicSites = () => { memo = null; };
