// login-setup-v1: a long-lived signed link ("set up your login") that turns into a fresh Supabase recovery link when clicked.
// Supabase's own recovery links expire in about an hour; a pitch email can sit for days, so the email carries this instead.
import { createHmac, timingSafeEqual } from "node:crypto";

export type LoginSetup = { u: string; e: string; x: number }; // auth user id, email, expiry (ms)

const secret = () => String((import.meta.env as any).CRM_DEMO_SECRET || (globalThis as any).process?.env?.CRM_DEMO_SECRET || (import.meta.env as any).SUPABASE_SERVICE_ROLE_KEY || (globalThis as any).process?.env?.SUPABASE_SERVICE_ROLE_KEY || "");
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sig = (body: string) => createHmac("sha256", "login-setup:" + secret()).update(body).digest("base64url");

export function signLoginSetup(p: LoginSetup): string {
  const body = b64(JSON.stringify(p));
  return body + "." + sig(body);
}

export function readLoginSetup(token: string | null | undefined): LoginSetup | null {
  try {
    const [body, s] = String(token || "").split(".");
    if (!body || !s || !secret()) return null;
    const a = Buffer.from(sig(body)), b = Buffer.from(s);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as LoginSetup;
    if (!p || !p.u || !p.e || !(p.x > Date.now())) return null;
    return p;
  } catch { return null; }
}
