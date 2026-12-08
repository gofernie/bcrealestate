// press-portal v1: helpers for the private press room (/press).
// Journalists are NOT Supabase auth users (so they can never reach /admin). They get a signed cookie after a one-time email link.
import { createClient } from "@supabase/supabase-js";
import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";

export const PRESS_COOKIE = "press_session";
const SESSION_DAYS = 30;
const LINK_MINUTES = 60;

export const pressDb = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const secret = () => String(import.meta.env.PRESS_SECRET || "") || createHash("sha256").update("press:" + String(import.meta.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest("hex");
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function makeSessionValue(contactId: string) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const body = `${contactId}.${exp}`;
  return { value: `${body}.${sign(body)}`, maxAge: SESSION_DAYS * 86400 };
}

export async function readPressSession(cookies: any) {
  const raw = String(cookies.get(PRESS_COOKIE)?.value || "");
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  const want = Buffer.from(sign(`${id}.${exp}`)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (!(Number(exp) > Date.now())) return null;
  const { data } = await pressDb().from("press_contacts").select("*").eq("id", id).maybeSingle();
  return data && data.status === "approved" ? data : null;
}

export const cleanEmail = (v: any) => String(v || "").trim().toLowerCase().slice(0, 200);
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export function siteOrigin(url: URL) {
  if (import.meta.env.DEV) return url.origin;
  return String(import.meta.env.PUBLIC_SITE_URL || "https://bc.realestate").replace(/\/$/, "");
}

/** Make a one-time sign-in link and email it. */
export async function sendPressLink(contact: any, origin: string, firstTime = false) {
  const token = randomBytes(32).toString("base64url");
  await pressDb().from("press_tokens").insert({ token_hash: hashToken(token), contact_id: contact.id, expires_at: new Date(Date.now() + LINK_MINUTES * 60000).toISOString() });
  const link = `${origin}/press/auth?t=${token}`;
  const hi = contact.name ? `Hi ${String(contact.name).split(" ")[0]},` : "Hi,";
  const intro = firstTime
    ? "You're approved for the bc.realestate press room: market stats, charts you can publish, recent guides, and a comment from a local REALTOR®."
    : "Here's your sign-in link for the bc.realestate press room.";
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:520px">
<p>${hi}</p><p>${intro}</p>
<p><a href="${link}" style="display:inline-block;background:#111;color:#fff;padding:11px 18px;text-decoration:none;font-weight:600">Open the press room</a></p>
<p style="color:#666;font-size:13px">This link works once and expires in ${LINK_MINUTES} minutes. After that you'll stay signed in on this device for ${SESSION_DAYS} days.<br>Didn't ask for this? Ignore this email.</p>
<p style="color:#666;font-size:13px">Chris Crump, REALTOR® · bc.realestate</p></div>`;
  const text = `${hi}\n\n${intro}\n\nOpen the press room: ${link}\n\nThis link works once and expires in ${LINK_MINUTES} minutes.\n\nChris Crump, REALTOR® - bc.realestate`;
  return sendMail(contact.email, firstTime ? "You're in: bc.realestate press room" : "Your bc.realestate press room link", html, text);
}

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const key = import.meta.env.RESEND_API_KEY;
  const from = import.meta.env.PRESS_EMAIL_FROM || import.meta.env.LEAD_EMAIL_FROM || "bc.realestate <onboarding@resend.dev>";
  if (!key) { console.log("[press] no RESEND_API_KEY, would send:", to, subject, text); return { ok: true, dry: true }; }
  try { await new Resend(key).emails.send({ from, to: [to], replyTo: pressAlertTo(), subject, html, text }); return { ok: true }; }
  catch (e: any) { console.error("[press] email failed", e?.message); return { ok: false }; }
}
export const pressAlertTo = () => String(import.meta.env.PRESS_ALERT_TO || "chris@crump.ca");

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const esc = (s: any) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
