// crm-demo-v1: signed one-click links that sign an agent into their demo site's CRM, locked to their own contact.
import { createHmac, timingSafeEqual } from "node:crypto";

export const CRM_DEMO_COOKIE = "crm_demo";
export type CrmDemo = { s: string; k: string; e: string; u: string; x: number }; // site, person key, allowed email, demo user id, expiry (ms)

const secret = () => String((import.meta.env as any).CRM_DEMO_SECRET || (globalThis as any).process?.env?.CRM_DEMO_SECRET || (import.meta.env as any).SUPABASE_SERVICE_ROLE_KEY || (globalThis as any).process?.env?.SUPABASE_SERVICE_ROLE_KEY || "");
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sig = (body: string) => createHmac("sha256", "crm-demo:" + secret()).update(body).digest("base64url");

export function signCrmDemo(p: CrmDemo) {
  const body = b64(JSON.stringify(p));
  return body + "." + sig(body);
}

export function readCrmDemo(token: string | null | undefined): CrmDemo | null {
  try {
    const [body, s] = String(token || "").split(".");
    if (!body || !s || !secret()) return null;
    const a = Buffer.from(sig(body)), b = Buffer.from(s);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p || !p.s || !p.k || !p.u || !(Number(p.x) > Date.now())) return null;
    return p as CrmDemo;
  } catch { return null; }
}

// What a CRM-demo session may reach. Pages: only their own contact. APIs: only what that page uses, only for that contact.
export async function crmDemoBlock(demo: CrmDemo, pathname: string, url: URL, request: Request): Promise<{ redirect?: string; deny?: string } | null> {
  const home = `/admin/person?site_id=${encodeURIComponent(demo.s)}&key=${encodeURIComponent(demo.k)}`;
  const p = pathname.replace(/\/+$/, "");
  if (p === "/crm-demo") return null;
  if (!p.startsWith("/admin/api/")) {
    if (p === "/admin/person" && url.searchParams.get("site_id") === demo.s && url.searchParams.get("key") === demo.k) return null;
    if (p === "/admin/plans" && url.searchParams.get("site_id") === demo.s) return null; // email plans are part of the CRM
    return { redirect: home };
  }
  const api = p.slice("/admin/api/".length);
  // the seller email values the listing in the background: allow plain read-only CMA lookups, not the AI photo read or back-testing
  if (api === "cma") return request.method === "GET" && !["photoread", "backtest", "blind1", "fresh"].some((k) => url.searchParams.has(k)) ? null : { deny: "Not part of the CRM demo." };
  if (!["people", "person-email", "plans", "checklist", "listing-search"].includes(api)) return { deny: "Not part of the CRM demo." };
  if (url.searchParams.get("site_id") && url.searchParams.get("site_id") !== demo.s) return { deny: "Not part of the CRM demo." };
  if (url.searchParams.get("key") && url.searchParams.get("key") !== demo.k) return { deny: "Not part of the CRM demo." };
  if (request.method === "GET" || request.method === "HEAD") return null;
  const b: any = await request.clone().json().catch(() => ({}));
  if (b.site_id && b.site_id !== demo.s) return { deny: "Not part of the CRM demo." };
  if (b.key && b.key !== demo.k) return { deny: "In the demo you can only work on your own contact." };
  if (api === "people" && ["create_person", "link_partner"].includes(String(b.action || ""))) return { deny: "Adding other people is turned off in the demo." };
  if (api === "person-email" && b.to && String(b.to).trim().toLowerCase() !== String(demo.e || "").toLowerCase()) return { deny: "In the demo, emails only go to you." };
  return null;
}
