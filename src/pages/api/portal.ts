// client-portal-v1: sign-in links, sign out, linking this browser to the buyer, and saved-search changes.
import type { APIRoute } from "astro";
import { Resend } from "resend";
import { sbPortal, portalSite, readSession, readLiveSession, revokeSessions, clearSessionCookies, normEmail, isEmail, newToken, hashToken, visitorHash, isKnownContact, LINK_MINUTES, citySlug, newCode, hashCode, exactLike, createAuthSession, setSessionCookies } from "../../lib/clientPortal";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// portal-harden-v1: limits on sign-in emails
const PER_EMAIL_HOUR = 5;      // links to one address
const PER_VISITOR_HOUR = 10;   // links requested from one visitor (IP), any addresses
const UNKNOWN_PER_VISITOR_HOUR = 3; // links to addresses that aren't contacts yet, from one visitor

export const POST: APIRoute = async (ctx) => {
  const { request, cookies, url } = ctx; // clientAddress is read lazily below: it throws on hosts that do not provide it
  try {
    const body: any = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    const db = sbPortal();
    const site = await portalSite(db, url);
    if (!site) return json({ ok: false, error: "Site not found." }, 404);

    if (action === "request-link") {
      const email = normEmail(body.email);
      if (String(body.website || "").trim()) return json({ ok: true }); // hidden honeypot field: only bots fill it
      if (!isEmail(email)) return json({ ok: false, error: "Enter a valid email address." }, 400);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const ip = String(request.headers.get("x-nf-client-connection-ip") || request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || (() => { try { return String((ctx as any).clientAddress || ""); } catch { return ""; } })();
      const vh = visitorHash(ip || "unknown");
      const [{ count: perEmail }, { count: perVisitor }, known] = await Promise.all([
        db.from("client_login_tokens").select("token_hash", { count: "exact", head: true }).eq("site_id", site.id).eq("email", email).gte("created_at", since),
        db.from("client_login_tokens").select("token_hash", { count: "exact", head: true }).eq("ip_hash", vh).gte("created_at", since),
        isKnownContact(db, site, email),
      ]);
      if ((perVisitor || 0) >= PER_VISITOR_HOUR) return json({ ok: false, error: "Too many sign-in requests. Please try again in an hour." }, 429);
      if (!known) {
        const { count: unknownCount } = await db.from("client_login_tokens").select("token_hash", { count: "exact", head: true }).eq("ip_hash", vh).eq("known", false).gte("created_at", since);
        if ((unknownCount || 0) >= UNKNOWN_PER_VISITOR_HOUR) return json({ ok: false, error: "Too many sign-in requests. Please try again in an hour." }, 429);
      }
      if ((perEmail || 0) >= PER_EMAIL_HOUR) return json({ ok: true }); // quietly stop after 5 links an hour to one address
      const token = newToken();
      const code = newCode(); // portal-code-v1
      const sessionId = String(body.session_id || "").slice(0, 80) || null;
      const { error } = await db.from("client_login_tokens").insert({
        token_hash: hashToken(token), code_hash: hashCode(site.id, email, code), site_id: site.id, email, session_id: sessionId, ip_hash: vh, known,
        expires_at: new Date(Date.now() + LINK_MINUTES * 60_000).toISOString(),
      });
      if (error) return json({ ok: false, error: /client_login_tokens/.test(error.message) ? "Sign-in isn't set up yet (run the client portal migration)." : error.message }, 500);

      const key = import.meta.env.RESEND_API_KEY;
      if (!key) return json({ ok: false, error: "Email isn't set up." }, 500);
      let agentName = "", agentEmail = "";
      if (site.agent_id) {
        const { data: a } = await db.from("agents").select("name, email").eq("id", site.agent_id).maybeSingle();
        agentName = String(a?.name || "").trim(); agentEmail = String(a?.email || "").trim();
      }
      const siteName = String(site.site_name || site.domain || "").trim();
      const link = `${url.origin}/portal/verify?t=${encodeURIComponent(token)}&city=${encodeURIComponent(citySlug(site.city))}`;
      const accent = /^#[0-9a-f]{6}$/i.test(String(site.accent_color || "")) ? site.accent_color : "#14201c";
      const r = await new Resend(key).emails.send({
        from: import.meta.env.LEAD_EMAIL_FROM || "Locus <onboarding@resend.dev>",
        to: [email],
        ...(agentEmail ? { replyTo: agentEmail } : {}),
        subject: `${code} is your sign-in code for ${siteName}`,
        text: [`Your sign-in code: ${code}`, "", `Or sign in with this link:`, link, "", `The code and link work once and expire in ${LINK_MINUTES} minutes.`, "Didn't ask for this? Ignore this email.", "", agentName, siteName].filter((l) => l !== undefined).join("\n"),
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:28px 20px;color:#14201c;line-height:1.55;">
          <h2 style="margin:0 0 12px;font-size:22px;">Sign in to ${esc(siteName)}</h2>
          <p style="margin:0 0 22px;">See your saved homes, searches and the shortlists ${esc(agentName || "your agent")} sent you.</p>
          <p style="margin:0 0 6px;color:#65716c;font-size:14px;">Your sign-in code</p>
          <p style="margin:0 0 22px;font-size:34px;font-weight:700;letter-spacing:8px;font-family:Menlo,Consolas,monospace;">${code}</p>
          <p style="margin:0 0 12px;color:#65716c;font-size:14px;">Or sign in with one tap:</p>
          <p style="margin:0 0 22px;"><a href="${esc(link)}" style="display:inline-block;padding:13px 20px;border-radius:8px;background:${accent};color:#fff;font-weight:700;text-decoration:none;">Sign in</a></p>
          <p style="margin:0;color:#65716c;font-size:13px;">The code and link work once and expire in ${LINK_MINUTES} minutes. Didn't ask for this? Ignore this email.</p>
          ${agentName ? `<p style="margin:22px 0 0;">${esc(agentName)}<br><span style="color:#65716c;">${esc(siteName)}</span></p>` : ""}
        </div>`,
      });
      if (r.error) { console.error("portal link email failed", r.error); return json({ ok: false, error: "Couldn't send the email. Try again in a minute." }, 502); }
      return json({ ok: true });
    }

    if (action === "verify-code") {
      /* portal-code-v1: the 6-digit code from the sign-in email. Only the newest code counts, 5 tries each. */
      const email = normEmail(body.email), code = String(body.code || "").replace(/\D/g, "");
      if (!isEmail(email) || code.length !== 6) return json({ ok: false, error: "Enter the 6-digit code from the email." }, 400);
      const { data: rows } = await db.from("client_login_tokens").select("*").eq("site_id", site.id).eq("email", email).not("code_hash", "is", null).order("created_at", { ascending: false }).limit(1);
      const row: any = rows?.[0];
      if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return json({ ok: false, error: "That code has expired. Send yourself a new one." }, 400);
      if ((row.attempts || 0) >= 5) return json({ ok: false, error: "Too many tries. Send yourself a new code." }, 429);
      if (row.code_hash !== hashCode(site.id, email, code)) {
        await db.from("client_login_tokens").update({ attempts: (row.attempts || 0) + 1 }).eq("token_hash", row.token_hash);
        return json({ ok: false, error: "That code isn't right. Check the email and try again." }, 400);
      }
      const { data: used } = await db.from("client_login_tokens").update({ used_at: new Date().toISOString() }).eq("token_hash", row.token_hash).is("used_at", null).select("token_hash");
      if (!used?.length) return json({ ok: false, error: "That code was already used. Send yourself a new one." }, 400);
      const sessionId = String(body.session_id || row.session_id || "").slice(0, 80);
      if (sessionId) await db.from("client_sessions").upsert({ site_id: site.id, email, session_id: sessionId }, { onConflict: "site_id,email,session_id" });
      const { data: lead } = await db.from("intent_leads").select("name").eq("site_id", site.id).ilike("email", exactLike(email)).neq("name", "").limit(1);
      const first = String(lead?.[0]?.name || "").trim().split(/\s+/)[0] || email.split("@")[0];
      const authSid = await createAuthSession(db, site.id, email, request.headers.get("user-agent") || "");
      setSessionCookies(cookies, url, site.id, email, first, authSid);
      return json({ ok: true });
    }

    if (action === "sign-out") {
      const cur = readSession(cookies, site.id);
      if (cur) await revokeSessions(db, site.id, cur.email, cur.sid); // this device can't be used again, even with a copied cookie
      clearSessionCookies(cookies);
      return json({ ok: true });
    }

    const me = await readLiveSession(db, cookies, site.id);
    if (!me) { clearSessionCookies(cookies); return json({ ok: false, error: "Please sign in again." }, 401); }

    if (action === "sign-out-all") {
      await revokeSessions(db, site.id, me.email);
      clearSessionCookies(cookies);
      return json({ ok: true });
    }

    if (action === "link-session") {
      const sid = String(body.session_id || "").slice(0, 80);
      if (sid) await db.from("client_sessions").upsert({ site_id: site.id, email: me.email, session_id: sid }, { onConflict: "site_id,email,session_id" });
      return json({ ok: true });
    }

    if (action === "search") {
      const id = String(body.id || ""), op = String(body.op || "");
      const { data: s } = await db.from("saved_searches").select("id, email, filters").eq("id", id).maybeSingle();
      if (!s || normEmail(s.email) !== me.email) return json({ ok: false, error: "Search not found." }, 404);
      const patch: any =
        op === "pause" ? { active: false } :
        op === "resume" ? { active: true } :
        op === "daily" ? { frequency: "daily" } :
        op === "update" ? { frequency: "update" } :
        op === "delete" ? { active: false, filters: { ...(s.filters || {}), deleted: true } } : null;
      if (!patch) return json({ ok: false, error: "Unknown change." }, 400);
      const { error } = await db.from("saved_searches").update(patch).eq("id", id);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (e: any) {
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
};
