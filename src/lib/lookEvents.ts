// look-events v1: loads the anonymous "Search this look" counts for /admin/photo-searches.
import { createClient } from "@supabase/supabase-js";

async function loadLookEvents(since: string) {
  const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const pageSize = 1000, maxPages = 40;
  const rows: any[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await db.from("look_events").select("created_at,event,host,visit,device,listing_id,item,target,detail")
      .gte("created_at", since).order("id", { ascending: false }).range(i * pageSize, i * pageSize + pageSize - 1);
    if (error) return { rows, problem: error.message, capped: false };
    rows.push(...(data || []));
    if ((data || []).length < pageSize) return { rows, problem: "", capped: false };
  }
  return { rows, problem: "", capped: true };
}

const isLocal = (h: string) => /(^|\.)localhost$|^127\./.test(h);
type Sum = { saw: number; opened: number; searched: number; clicked: number; searches: number; store: number; original: number };

/** Totals for the admin page. local = only tests from localhost; otherwise only real sites. */
export async function lookStats(since: string, local: boolean) {
  const { rows, problem, capped } = await loadLookEvents(since);
  const R = rows.filter((r) => isLocal(r.host) === local);

  const sum = (list: any[]): Sum => {
    const visits = (e: string) => new Set(list.filter((r) => r.event === e).map((r) => r.visit)).size;
    const clicks = list.filter((r) => r.event === "clicked");
    return {
      saw: visits("shown"), opened: visits("opened"), searched: visits("searched"), clicked: visits("clicked"),
      searches: list.filter((r) => r.event === "searched").length,
      store: clicks.filter((r) => r.target === "store").length,
      original: clicks.filter((r) => r.target === "original").length,
    };
  };
  const all = sum(R);
  const groupBy = (key: (r: any) => string, list = R) => {
    const m = new Map<string, any[]>();
    for (const r of list) { const k = key(r); if (!k) continue; (m.get(k) || m.set(k, []).get(k)!).push(r); }
    return m;
  };
  const sites = [...groupBy((r) => r.host)].map(([host, l]) => ({ host, ...sum(l) })).sort((a, b) => b.searches - a.searches || b.saw - a.saw);
  const devices = [...groupBy((r) => r.device || "desktop")].map(([name, l]) => ({ name, ...sum(l) }));
  const items = [...groupBy((r) => String(r.item || "").toLowerCase(), R.filter((r) => r.event === "searched" || r.event === "clicked"))]
    .map(([item, l]) => ({ item, searches: l.filter((r) => r.event === "searched").length, clicks: l.filter((r) => r.event === "clicked").length }))
    .sort((a, b) => b.searches - a.searches || b.clicks - a.clicks).slice(0, 15);
  const recent = R.filter((r) => r.event === "searched" || r.event === "clicked").slice(0, 40);
  const missing = /look_events/.test(problem) && /(find|exist|schema)/i.test(problem);
  const first = R.reduce((t: string, r: any) => (!t || String(r.created_at) < t ? String(r.created_at) : t), ""); // look-since-v1
  return { all, sites, devices, items, recent, problem, missing, capped, first };
}

// Lives here, not in the page: the Astro compiler reads two divisions on one line as a regex and the build fails.
export const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 1000) / 10}%` : "\u2014");
