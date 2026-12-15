// client-portal-v1: buyers sign in to an agent's site with an email link (no password) and see their saved homes,
// saved searches and the shortlists the agent sent them. One account per site + email; nothing is shared between sites.
import { createClient } from "@supabase/supabase-js";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const sbPortal = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
export const COOKIE = "lh_client";
export const NAME_COOKIE = "lh_cn"; // readable by the page script, only used to show "My homes" vs "Sign in" in the nav
const SESSION_DAYS = 60;
export const LINK_MINUTES = 30;
// portal-code-v1: a 6-digit code goes in the sign-in email next to the link; stored only as a keyed hash
export const citySlug = (v: any) => String(v || "").trim().toLowerCase().replace(/\s+/g, "-");
export const newCode = () => String(randomInt(0, 1000000)).padStart(6, "0");
export const hashCode = (siteId: string, email: string, code: string) => createHmac("sha256", secret()).update(`code:${siteId}:${email}:${code}`).digest("hex");

// portal-harden-v1: the portal's own signing secret (PORTAL_SECRET in Netlify and .env). Until it is set, it falls back to the
// service key so nothing breaks. Changing it signs every client out.
const secret = () => {
  const own = String(import.meta.env.PORTAL_SECRET || process.env.PORTAL_SECRET || "");
  return own.length >= 24 ? own : String(import.meta.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "") + ":client-portal";
};
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString("utf8");
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

export const normEmail = (v: any) => String(v || "").trim().toLowerCase();
/** For .ilike(): match this exact address (case-insensitive) - "_" and "%" in an email must not act as wildcards. */
export const exactLike = (v: string) => String(v || "").replace(/[\\%_]/g, (m) => "\\" + m);
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 200;
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export type ClientSession = { siteId: string; email: string; exp: number; sid: string };

export function makeSessionCookie(siteId: string, email: string, sid: string) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const body = b64(JSON.stringify({ s: siteId, e: email, x: exp, i: sid }));
  return { value: `${body}.${sign(body)}`, maxAge: SESSION_DAYS * 86400 };
}

export function readSession(cookies: any, siteId: string | null | undefined): ClientSession | null {
  try {
    const raw = String(cookies.get(COOKIE)?.value || "");
    const [body, sig] = raw.split(".");
    if (!body || !sig) return null;
    const want = Buffer.from(sign(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    const d = JSON.parse(unb64(body));
    if (!d?.e || !d?.s || !d?.i || !(d.x > Date.now())) return null;
    if (siteId && d.s !== siteId) return null; // a session only works on the site it was made for
    return { siteId: d.s, email: d.e, exp: d.x, sid: String(d.i) };
  } catch {
    return null;
  }
}

/** portal-harden-v1: the signed cookie AND a live (not signed-out) row in client_auth_sessions. */
export async function readLiveSession(db: any, cookies: any, siteId: string | null | undefined): Promise<ClientSession | null> {
  const s = readSession(cookies, siteId);
  if (!s) return null;
  try {
    const { data } = await db.from("client_auth_sessions").select("id, email, site_id, revoked_at, last_seen_at").eq("id", s.sid).maybeSingle();
    if (!data || data.revoked_at || data.site_id !== s.siteId || normEmail(data.email) !== s.email) return null;
    if (!data.last_seen_at || Date.now() - new Date(data.last_seen_at).getTime() > 3600_000) await db.from("client_auth_sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", s.sid);
    return s;
  } catch {
    return null;
  }
}

export async function createAuthSession(db: any, siteId: string, email: string, userAgent: string) {
  const { data, error } = await db.from("client_auth_sessions").insert({ site_id: siteId, email: normEmail(email), user_agent: String(userAgent || "").slice(0, 300), last_seen_at: new Date().toISOString() }).select("id").single();
  if (error) throw error;
  return String(data.id);
}

export async function revokeSessions(db: any, siteId: string, email: string, onlySid?: string) {
  let q = db.from("client_auth_sessions").update({ revoked_at: new Date().toISOString() }).eq("site_id", siteId).eq("email", normEmail(email)).is("revoked_at", null);
  if (onlySid) q = q.eq("id", onlySid);
  return q;
}

/** A visitor fingerprint for rate limits: the IP, hashed so raw addresses are never stored. */
export const visitorHash = (ip: string) => createHmac("sha256", secret()).update("ip:" + String(ip || "")).digest("hex").slice(0, 32);

/** Is this email already one of the site's contacts (lead, saved search, shortlist, portal item or past sign-in)? */
export async function isKnownContact(db: any, site: any, email: string) {
  const e = exactLike(normEmail(email));
  const checks = [
    db.from("intent_leads").select("id", { head: true, count: "exact" }).eq("site_id", site.id).ilike("email", e),
    db.from("portal_items").select("id", { head: true, count: "exact" }).eq("site_id", site.id).eq("email", normEmail(email)),
    db.from("client_auth_sessions").select("id", { head: true, count: "exact" }).eq("site_id", site.id).eq("email", normEmail(email)),
    db.from("saved_searches").select("id", { head: true, count: "exact" }).ilike("email", e),
    ...(site.agent_id ? [db.from("shortlist_sends").select("id", { head: true, count: "exact" }).eq("agent_id", site.agent_id).ilike("client_email", e)] : []),
  ];
  const res = await Promise.all(checks.map((q) => q.then((r: any) => r.count || 0).catch(() => 0)));
  return res.some((n) => n > 0);
}

export function setSessionCookies(cookies: any, url: URL, siteId: string, email: string, firstName: string, sid: string) {
  const secure = url.protocol === "https:";
  const c = makeSessionCookie(siteId, email, sid);
  cookies.set(COOKIE, c.value, { path: "/", httpOnly: true, secure, sameSite: "lax", maxAge: c.maxAge });
  cookies.set(NAME_COOKIE, encodeURIComponent(firstName || "you"), { path: "/", httpOnly: false, secure, sameSite: "lax", maxAge: c.maxAge });
}

export function clearSessionCookies(cookies: any) {
  cookies.delete(COOKIE, { path: "/" });
  cookies.delete(NAME_COOKIE, { path: "/" });
}

/** The site this request is for: the agent's domain (or ?siteDomain= / *.localhost on the dev server). */
export async function portalSite(db: any, url: URL) {
  const pv = String(url.searchParams.get("siteDomain") || "").trim().toLowerCase().replace(/^www\./, "");
  let host = pv || url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.localhost$/, ".bc.realestate");
  if (host === "localhost" || host === "127.0.0.1") host = "bc.realestate";
  const { data } = await db.from("sites").select("*").eq("domain", host).limit(20);
  const rows: any[] = data || [];
  /* portal-city-v1: bc.realestate has one site per city, so use the ?city= the nav link passes (else Nanaimo) */
  if (rows.length > 1) { const c = citySlug(url.searchParams.get("city")); return rows.find((r) => c && (citySlug(r.city) === c || citySlug(r.primary_city) === c)) || rows.find((r) => citySlug(r.city) === "nanaimo") || rows[0]; }
  return rows[0] || null;
}

export const siteCities = (site: any) => {
  const out = new Set<string>();
  const add = (c: any) => { const v = String(c || "").trim().toLowerCase(); if (v) { out.add(v); out.add(v.replace(/\s+/g, "-")); out.add(v.replace(/-/g, " ")); } };
  add(site?.city); add(site?.primary_city);
  for (const m of Array.isArray(site?.secondary_markets) ? site.secondary_markets : []) add(m?.city);
  return [...out];
};

const fixImg = (u: any) => { const v = String(u || "").trim(); return !v ? "" : /^https?:\/\//.test(v) ? v : "https://cdn.repliers.io/" + v.replace(/^\/+/, ""); };

/** Everything the portal shows for one buyer on one site. */
export async function loadPortal(db: any, site: any, email: string) {
  const siteId = site.id;
  // Browsers this buyer has used: ones they signed in on, plus ones they gave this email on (lead forms, saved searches)
  const [{ data: linked }, { data: leads }] = await Promise.all([
    db.from("client_sessions").select("session_id").eq("site_id", siteId).eq("email", email).limit(200),
    db.from("intent_leads").select("id, session_id, name, phone, created_at, email").eq("site_id", siteId).ilike("email", exactLike(email)).order("created_at", { ascending: false }).limit(200),
  ]);
  const leadsOk = (leads || []).filter((l: any) => normEmail(l.email) === email); // belt and braces on the exact match
  const sessionIds = [...new Set([...(linked || []).map((r: any) => r.session_id), ...leadsOk.map((r: any) => r.session_id)].filter(Boolean))];
  const name = String(leadsOk.find((l: any) => l.name)?.name || "").trim();
  const leadIds = new Set(leadsOk.map((l: any) => l.id));

  // Saved homes: Love and Like reactions from those browsers on this site
  let homes: any[] = [];
  if (sessionIds.length) {
    const { data: rx } = await db.from("intent_listing_reactions")
      .select("listing_id, mls_number, address, price, beds, baths, sqft, area, decision, updated_at")
      .eq("site_id", siteId).in("session_id", sessionIds.slice(0, 100)).in("decision", ["love", "maybe"])
      .order("updated_at", { ascending: false }).limit(300);
    const best = new Map<string, any>();
    for (const r of rx || []) {
      const k = String(r.mls_number || r.listing_id || "");
      if (!k) continue;
      const prev = best.get(k);
      if (!prev || (prev.decision !== "love" && r.decision === "love")) best.set(k, r);
    }
    homes = [...best.values()];
    const mlsList = homes.map((h) => String(h.mls_number || h.listing_id || "")).filter(Boolean);
    if (mlsList.length) {
      const { data: live } = await db.from("listing_rows").select("mls_number, image_url, price, status, address, beds, baths, sqft, normalized_area").in("mls_number", mlsList.slice(0, 300));
      const byMls = new Map((live || []).map((r: any) => [String(r.mls_number), r]));
      homes = homes.map((h) => {
        const k = String(h.mls_number || h.listing_id || "");
        const l: any = byMls.get(k);
        const was = Number(String(h.price || "").replace(/[^\d.]/g, "")) || 0;
        const now = Number(l?.price || 0) || 0;
        return {
          mls: k,
          decision: h.decision,
          address: String(l?.address || h.address || "").split(",")[0],
          area: String(l?.normalized_area || h.area || "").replace(/^[A-Z][a-z]\s+/, ""),
          beds: l?.beds ?? h.beds, baths: l?.baths ?? h.baths, sqft: l?.sqft ?? h.sqft,
          price: now || was,
          priceWas: was && now && Math.abs(now - was) >= 1000 ? was : 0,
          active: !!l && String(l.status || "A") === "A",
          image: fixImg(l?.image_url),
          savedAt: h.updated_at,
        };
      });
    }
    homes.sort((a, b) => (a.decision === b.decision ? 0 : a.decision === "love" ? -1 : 1) || (Number(b.active) - Number(a.active)));
  }

  // Saved searches with this email, for this site's cities (or made on this site)
  const cities = siteCities(site);
  const { data: ss } = await db.from("saved_searches").select("id, city, channel, frequency, active, filters, created_at, email").ilike("email", exactLike(email)).order("created_at", { ascending: false }).limit(50);
  const searches = (ss || []).filter((s: any) => normEmail(s.email) === email)
    .filter((s: any) => leadIds.has(s?.filters?.lead_id) || cities.includes(String(s.city || "").toLowerCase()))
    .filter((s: any) => !s?.filters?.deleted)
    .map((s: any) => ({ id: s.id, name: String(s?.filters?.name || "Saved search").replace(/^Saved property search$/i, "Saved search"), url: String(s?.filters?.url || ""), active: !!s.active, frequency: s.frequency === "daily" ? "daily" : "update", city: s.city }));

  // Shortlists the agent sent to this email
  let shortlists: any[] = [];
  if (site.agent_id) {
    const { data: sl } = await db.from("shortlist_sends").select("id, shortlist_url, shortlist_slug, search_area, search_city, sent_at, created_at, client_name").eq("agent_id", site.agent_id).ilike("client_email", exactLike(email)).order("created_at", { ascending: false }).limit(30);
    shortlists = (sl || []).filter((s: any) => s.shortlist_url || s.shortlist_slug).map((s: any) => ({
      url: String(s.shortlist_url || `/shortlists/${s.shortlist_slug}`),
      title: [s.search_area, s.search_city].filter(Boolean).map((x: string) => String(x).replace(/-/g, " ")).join(", ") || "Homes picked for you",
      sentAt: s.sent_at || s.created_at,
    }));
  }

  return { name, homes, searches, shortlists };
}

// ---------- client-portal-v2: agent-loaded items and the trusted pros list ----------
export const CLIENT_BUCKET = "client-files";

/** "2566-steve-ellis-rd-property-brochure.pdf" -> "2566 Steve Ellis Rd Property Brochure". Leaves real titles alone. */
export function prettyName(v: any): string {
  let s = String(v || "").trim();
  if (!s) return "";
  const looksLikeFile = /\.[a-z0-9]{2,5}$/i.test(s) || /[-_]/.test(s) && !/\s/.test(s);
  if (!looksLikeFile) return s;
  s = s.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return s.replace(/\b([a-z])([a-z]*)\b/g, (_m, a, b) => a.toUpperCase() + b);
}

export async function loadPros(db: any, siteId: string) {
  const { data } = await db.from("trusted_pros").select("*").eq("site_id", siteId).eq("active", true).order("category").order("sort_order").order("name");
  return data || [];
}

/** This client's items, newest first. Files and photos get signed links that work for an hour. */
export async function loadPortalItems(db: any, siteId: string, email: string, signed = true, sharedOnly = false) {
  let q = db.from("portal_items").select("*").eq("site_id", siteId).eq("email", normEmail(email));
  if (sharedOnly) q = q.not("shared_at", "is", null); // client-portal-v3: drafts stay hidden from the client
  const { data } = await q.order("created_at", { ascending: false }).limit(200);
  const items: any[] = data || [];
  const paths = items.map((i) => i.storage_path).filter(Boolean);
  if (signed && paths.length) {
    const { data: urls } = await db.storage.from(CLIENT_BUCKET).createSignedUrls(paths, 3600);
    const byPath = new Map((urls || []).map((u: any) => [u.path, u.signedUrl]));
    for (const i of items) if (i.storage_path) i.url = byPath.get(i.storage_path) || "";
  }
  const proIds = items.map((i) => i.pro_id).filter(Boolean);
  if (proIds.length) {
    const { data: pros } = await db.from("trusted_pros").select("*").in("id", proIds);
    const byId = new Map((pros || []).map((p: any) => [p.id, p]));
    for (const i of items) if (i.pro_id && byId.get(i.pro_id)) i.pro = byId.get(i.pro_id);
  }
  return items;
}

/** Email the client a short note ("I've added ... to your portal") with a sign-in button that works for 7 days. */
export async function sendPortalNote(db: any, site: any, email: string, origin: string, opts: { subject: string; lines: string[] }) {
  const key = import.meta.env.RESEND_API_KEY || process.env.RESEND_API_KEY;
  if (!key) throw new Error("Email isn't set up (RESEND_API_KEY).");
  const token = newToken();
  const { error } = await db.from("client_login_tokens").insert({ token_hash: hashToken(token), site_id: site.id, email: normEmail(email), expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() });
  if (error) throw error;
  let agentName = "", agentEmail = "";
  if (site.agent_id) {
    const { data: a } = await db.from("agents").select("name, email").eq("id", site.agent_id).maybeSingle();
    agentName = String(a?.name || "").trim(); agentEmail = String(a?.email || "").trim();
  }
  const siteName = String(site.site_name || site.domain || "").trim();
  const domain = String(site.domain || "").replace(/^www\./, "").toLowerCase();
  const local = origin.match(/^https?:\/\/(?:localhost|127\.0\.0\.1|[a-z0-9-]+\.localhost)(:\d+)?$/i);
  // on the dev server, send the client to the same site on localhost (agent.bc.realestate -> agent.localhost)
  const link = local
    ? (domain.endsWith(".bc.realestate") ? `http://${domain.replace(/\.bc\.realestate$/, ".localhost")}${local[1] || ""}` : `${origin}`) + `/portal/verify?t=${encodeURIComponent(token)}${domain.endsWith(".bc.realestate") ? "" : "&siteDomain=" + encodeURIComponent(domain)}`
    : `https://${domain}/portal/verify?t=${encodeURIComponent(token)}&city=${encodeURIComponent(citySlug(site.city))}`;
  const accent = /^#[0-9a-f]{6}$/i.test(String(site.accent_color || "")) ? site.accent_color : "#14201c";
  const e = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const { Resend } = await import("resend");
  const r = await new Resend(key).emails.send({
    from: import.meta.env.LEAD_EMAIL_FROM || "Locus <onboarding@resend.dev>",
    to: [normEmail(email)],
    ...(agentEmail ? { replyTo: agentEmail } : {}),
    subject: opts.subject,
    text: [...opts.lines, "", `Open your portal: ${link}`, "", agentName, siteName].join("\n"),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:540px;margin:0 auto;padding:28px 20px;color:#14201c;line-height:1.55;">
      ${opts.lines.map((l) => `<p style="margin:0 0 12px;">${e(l)}</p>`).join("")}
      <p style="margin:18px 0 22px;"><a href="${e(link)}" style="display:inline-block;padding:13px 20px;border-radius:8px;background:${accent};color:#fff;font-weight:700;text-decoration:none;">Open my portal</a></p>
      <p style="margin:0;color:#65716c;font-size:13px;">The button signs you in. It works once within 7 days; after that, sign in from ${e(siteName)} with your email.</p>
      ${agentName ? `<p style="margin:22px 0 0;">${e(agentName)}<br><span style="color:#65716c;">${e(siteName)}</span></p>` : ""}
    </div>`,
  });
  if (r.error) throw new Error(String((r.error as any).message || r.error));
}
