// site-redirects-v1: per-site 301s for old addresses (an agent's old blog post → a Locus page), set in Settings → Redirects.
// Stored on sites.redirects as [{ from: "/blog.html", to: "/market-intelligence" }]. Matching ignores case, query and a trailing slash.
import { createClient } from "@supabase/supabase-js";

export type Redirect = { from: string; to: string };
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
export const normPath = (p: string) => {
  let s = String(p || "").trim();
  try { if (/^https?:\/\//i.test(s)) s = new URL(s).pathname; } catch {}
  s = s.split(/[?#]/)[0];
  if (!s.startsWith("/")) s = "/" + s;
  return s.replace(/\/+$/, "").toLowerCase() || "/";
};
export function parseRedirects(text: string): Redirect[] {
  return String(text || "").split(/\r?\n/).map((l) => {
    const m = l.split(/\s*(?:→|->|=>|\s)\s*/).filter(Boolean);
    if (m.length < 2) return null;
    const from = normPath(m[0]); let to = m[1].trim();
    if (!/^https?:\/\//i.test(to)) to = "/" + to.replace(/^\/+/, "");
    return from !== "/" && from !== normPath(to) ? { from, to } : null;
  }).filter(Boolean).slice(0, 200) as Redirect[];
}
export const formatRedirects = (list: any) => (Array.isArray(list) ? list : []).map((r: any) => `${r.from} → ${r.to}`).join("\n");

const memo = new Map<string, { at: number; map: Map<string, string> }>();
export async function redirectFor(host: string, path: string): Promise<string | null> {
  const h = String(host || "").replace(/^www\./, "").toLowerCase(); if (!h) return null;
  let m = memo.get(h);
  if (!m || Date.now() - m.at > 300_000) {
    const map = new Map<string, string>();
    try {
      const sb = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
      const { data } = await sb.from("sites").select("redirects").in("domain", [h, "www." + h]).limit(1);
      for (const r of (Array.isArray(data?.[0]?.redirects) ? data![0].redirects : [])) if (r?.from && r?.to) map.set(normPath(r.from), String(r.to));
    } catch {}
    m = { at: Date.now(), map }; memo.set(h, m);
  }
  return m.map.get(normPath(path)) || null;
}
export const clearRedirectMemo = () => memo.clear();
