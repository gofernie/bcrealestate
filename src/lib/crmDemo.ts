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
// crm-demo-keys-v1: one contact can have several keys (e.g. two emails merged into one person), and the person page
// posts its main key, which may not be the one in the demo link. Treat every key of that same person as "their own".
const demoKeyCache = new Map<string, { t: number; keys: string[] }>();
async function demoKeys(demo: CrmDemo): Promise<string[]> {
  const ck = demo.s + "|" + demo.k, hit = demoKeyCache.get(ck);
  if (hit && Date.now() - hit.t < 60_000) return hit.keys;
  let keys = [demo.k];
  try {
    const { loadPeople } = await import("./crm");
    const { people } = await loadPeople(demo.s);
    const p: any = people.find((x: any) => (x.keys || []).includes(demo.k));
    if (p) keys = Array.from(new Set([demo.k, p.key, ...(p.keys || [])].filter(Boolean).map(String)));
  } catch (e) { console.error("crm demo keys", e); }
  demoKeyCache.set(ck, { t: Date.now(), keys });
  return keys;
}
const isOwn = async (demo: CrmDemo, k: string) => k === demo.k || (await demoKeys(demo)).includes(k);

export async function crmDemoBlock(demo: CrmDemo, pathname: string, url: URL, request: Request): Promise<{ redirect?: string; deny?: string } | null> {
  // crm-demo-full-v1: the demo is the agent's whole admin on their own demo site (the demo account is an ordinary
  // agent login, so the normal agent checks already keep it to that one site and off platform screens).
  // What stays locked: anything that would email someone other than them, and CRM changes to anyone but their own contact.
  const home = `/admin/person?site_id=${encodeURIComponent(demo.s)}&key=${encodeURIComponent(demo.k)}`;
  const p = pathname.replace(/\/+$/, "");
  if (p === "/crm-demo") return null;
  const qSite = url.searchParams.get("site_id");
  if (!p.startsWith("/admin/api/") && !p.startsWith("/api/")) return qSite && qSite !== demo.s ? { redirect: home } : null;
  if (p === "/admin/api/session-send" || /^\/api\/shortlists\/send-(email|feedback)$/.test(p)) return { deny: "In the demo, sending to buyers is turned off. Emails only go to you." };
  if (qSite && qSite !== demo.s) return { deny: "Not part of your demo." };
  if (request.method === "GET" || request.method === "HEAD") return null;
  const b: any = await request.clone().json().catch(() => ({}));
  if (b.site_id && b.site_id !== demo.s) return { deny: "Not part of your demo." };
  const api = p.startsWith("/admin/api/") ? p.slice("/admin/api/".length) : "";
  if (["people", "person-email", "plans", "checklist"].includes(api)) {
    if (b.key && !(await isOwn(demo, String(b.key)))) return { deny: "In the demo you can only change your own contact." };
    if (api === "people" && ["create_person", "link_partner"].includes(String(b.action || ""))) return { deny: "Adding other people is turned off in the demo." };
  }
  if (api === "person-email" && b.to && String(b.to).trim().toLowerCase() !== String(demo.e || "").toLowerCase()) return { deny: "In the demo, emails only go to you." };
  return null;
}
