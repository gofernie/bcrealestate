// crm-demo-v1: platform admin makes a one-click CRM demo link for an agent's demo site.
// Adds the agent as a contact on their own site, then returns https://<their demo domain>/crm-demo?t=<signed token>.
import type { APIRoute } from "astro";
import { sbAdmin, keysFor, normEmailX } from "../../../lib/crm";
import { signCrmDemo } from "../../../lib/crmDemo";
export const prerender = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, locals }) => {
  const access: any = (locals as any).adminAccess;
  if (!access?.isPlatformAdmin) return json({ ok: false, error: "Platform admin only." }, 403);
  const b: any = await request.json().catch(() => ({}));
  const siteId = String(b.site_id || "");
  const name = String(b.name || "").trim().slice(0, 120);
  const email = normEmailX(b.email);
  const listingMls = String(b.listing_mls || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || null;
  if (!UUID.test(siteId)) return json({ ok: false, error: "Pick a site." }, 400);
  if (!name || !email) return json({ ok: false, error: "Name and the agent's real email are needed." }, 400);
  const sb = sbAdmin();
  const { data: site } = await sb.from("sites").select("id, domain, agent_id").eq("id", siteId).maybeSingle();
  if (!site?.agent_id) return json({ ok: false, error: "That site has no agent login." }, 400);
  const domain = String(site.domain || "").replace(/^www\./, "");
  if (!/\.bc\.realestate$/.test(domain)) return json({ ok: false, error: "CRM demo links are for demo sites (name.bc.realestate) only." }, 400);
  const { data: u } = await sb.auth.admin.getUserById(site.agent_id);
  if (!u?.user) return json({ ok: false, error: "The demo login for this site is missing." }, 400);

  const key = keysFor(email, null)[0];
  if (!key) return json({ ok: false, error: "That email doesn't look right." }, 400);
  const { error } = await sb.from("crm_people").upsert({ site_id: siteId, person_key: key, display_name: name, email, manual: true, consent_express_on: new Date().toISOString().slice(0, 10), ...(listingMls ? { listing_mls: listingMls, is_seller: true } : {}), updated_at: new Date().toISOString() }, { onConflict: "site_id,person_key" });
  if (error) return json({ ok: false, error: "Couldn't add the contact: " + error.message }, 500);

  const days = Math.min(60, Math.max(1, Number(b.days) || 30));
  const t = signCrmDemo({ s: siteId, k: key, e: email, u: site.agent_id, x: Date.now() + days * 864e5 });
  const origin = new URL(request.url).hostname === "localhost" ? new URL(request.url).origin : `https://${domain}`;
  return json({ ok: true, url: `${origin}/crm-demo?t=${encodeURIComponent(t)}`, key, expiresDays: days });
};
