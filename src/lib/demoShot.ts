// demo-shot-v1: a short-lived signed ?__shot= token that lets the screenshot service load a demo site's home page
// past the demo password, so the pitch builder can grab the screenshot for the site-first email by itself.
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => String((import.meta.env as any).CRM_DEMO_SECRET || (globalThis as any).process?.env?.CRM_DEMO_SECRET || (import.meta.env as any).SUPABASE_SERVICE_ROLE_KEY || (globalThis as any).process?.env?.SUPABASE_SERVICE_ROLE_KEY || "");
const sig = (body: string) => createHmac("sha256", "demo-shot:" + secret()).update(body).digest("base64url");

export function signDemoShot(host: string, ttlMs = 10 * 60 * 1000) {
  const body = `${host.toLowerCase()}~${Date.now() + ttlMs}`;
  return Buffer.from(body).toString("base64url") + "." + sig(body);
}

export function readDemoShot(token: string | null | undefined, host: string): boolean {
  try {
    const [b, s] = String(token || "").split(".");
    if (!b || !s || !secret()) return false;
    const body = Buffer.from(b, "base64url").toString("utf8");
    const x = Buffer.from(sig(body)), y = Buffer.from(s);
    if (x.length !== y.length || !timingSafeEqual(x, y)) return false;
    const [h, exp] = body.split("~");
    return h === host.toLowerCase() && Number(exp) > Date.now();
  } catch { return false; }
}
