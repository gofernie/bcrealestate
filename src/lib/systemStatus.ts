// system-status-v1: every check behind /admin/system and the alert emails.
import { createClient } from "@supabase/supabase-js";
import { PAID_SITES } from "./paidSites";
import { smsChris } from "./demoChat";

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const db = () => createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

export type State = "ok" | "warn" | "fail" | "waiting";
export type Check = { key: string; group: "Listings" | "Scheduled jobs" | "Websites" | "Services"; name: string; state: State; detail: string; last?: string | null };

const HOUR = 3600e3;
const hoursSince = (iso: any) => (iso ? (Date.now() - new Date(iso).getTime()) / HOUR : Infinity);
export const ago = (iso: any) => {
  if (!iso) return "never";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

// maxH = longest normal gap between good runs; fails = failures in a row before it counts as down
const JOBS: { job: string; name: string; every: string; maxH: number; fails: number }[] = [
  { job: "saved-search-daily", name: "Saved search emails", every: "daily", maxH: 26, fails: 1 },
  { job: "watch-alerts", name: "Watched home alerts", every: "every 2 hours", maxH: 5, fails: 2 },
  { job: "morning", name: "Do today emails", every: "daily", maxH: 26, fails: 1 },
  { job: "drip", name: "Email plans", every: "daily", maxH: 26, fails: 1 },
  { job: "home-worth-updates", name: "Home value updates", every: "daily", maxH: 26, fails: 1 },
  { job: "sold-sync", name: "Sold data sync", every: "nightly", maxH: 26, fails: 1 },
  { job: "market-history", name: "Market stats", every: "hourly", maxH: 4, fails: 3 },
  { job: "scan-floorplans", name: "Floor plan scans", every: "after each refresh", maxH: 6, fails: 3 },
  { job: "news", name: "Local news", every: "daily", maxH: 26, fails: 1 },
  { job: "ski-alerts", name: "Ski alerts", every: "every 5 min, daytime and evening", maxH: 11, fails: 6 },
  { job: "social-sync", name: "Facebook and Instagram posts", every: "hourly", maxH: 4, fails: 3 }, // social-connect-v1
  { job: "health-check", name: "Lead and reaction test", every: "daily", maxH: 26, fails: 1 },
];

async function get(url: string, init: RequestInit = {}) {
  let last: any;
  for (let i = 0; i < 2; i++) { // one retry, so a single blip isn't a problem
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(6000) });
      if (r.status < 500) return r;
      last = new Error(`HTTP ${r.status}`);
    } catch (e: any) { last = e?.name === "TimeoutError" ? new Error("No answer in 6 seconds") : e; }
  }
  throw last;
}

async function safely(base: Omit<Check, "state" | "detail">, run: () => Promise<Partial<Check>>): Promise<Check> {
  try { return { state: "ok", detail: "", ...base, ...(await run()) }; }
  catch (e: any) { return { ...base, state: "fail", detail: String(e?.message || e).slice(0, 200) }; }
}

async function listingChecks(sb: any): Promise<Check[]> {
  const { data, error } = await sb.from("listing_markets").select("city, last_success_at, last_refresh_status, last_error").eq("enabled", true);
  if (error) return [{ key: "listings", group: "Listings", name: "Listing refresh", state: "fail", detail: error.message }];
  const rows: any[] = (data || []).filter((r: any) => !r.last_success_at || new Date(r.last_success_at).getFullYear() > 2001); // 2000 = queued by hand
  const newest = rows.map((r) => r.last_success_at).filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;
  const h = hoursSince(newest);
  const behind = rows.filter((r) => hoursSince(r.last_success_at) > 36);
  return [
    { key: "listings", group: "Listings", name: "Listing refresh", last: newest, state: h > 3 ? "fail" : h > 1 ? "warn" : "ok",
      detail: h > 1 ? "No city has refreshed recently. Expired homes may still show as for sale." : "One city every 10 minutes" },
    { key: "listings-cities", group: "Listings", name: "Cities up to date", state: behind.length ? "fail" : "ok",
      detail: behind.length ? `Over 36 hours old: ${behind.slice(0, 8).map((r) => r.city + (r.last_error ? ` (${String(r.last_error).slice(0, 60)})` : "")).join(", ")}${behind.length > 8 ? ` and ${behind.length - 8} more` : ""}` : `All ${rows.length} cities` },
  ];
}

async function jobChecks(sb: any, seed: boolean): Promise<Check[]> {
  const { data, error } = await sb.from("system_jobs").select("*");
  if (error) throw new Error(`system_jobs: ${error.message}`);
  const by = new Map<string, any>((data || []).map((r: any) => [r.job, r]));
  if (seed) { // the first live run starts each job's clock
    const missing = JOBS.filter((j) => !by.has(j.job)).map((j) => ({ job: j.job }));
    if (missing.length) await sb.from("system_jobs").upsert(missing, { onConflict: "job", ignoreDuplicates: true });
  }
  return JOBS.map((j) => {
    const r = by.get(j.job), base = { key: `job-${j.job}`, group: "Scheduled jobs" as const, name: j.name, last: r?.last_ok_at || null };
    if (!r || (!r.last_ok_at && !r.fail_count && hoursSince(r.created_at) <= j.maxH)) return { ...base, state: "waiting" as State, detail: `Runs ${j.every}. No report yet.` };
    if (r.fail_count >= j.fails) return { ...base, state: "fail" as State, detail: `Failed ${r.fail_count} time${r.fail_count === 1 ? "" : "s"} in a row: ${r.last_message || "no message"}` };
    if (hoursSince(r.last_ok_at || r.created_at) > j.maxH) return { ...base, state: "fail" as State, detail: hoursSince(r.last_started_at) <= j.maxH ? "Starts but never finishes" : `Not running. It should run ${j.every}.` };
    if (r.fail_count) return { ...base, state: "warn" as State, detail: `Last run failed: ${r.last_message || "no message"}` };
    return { ...base, state: "ok" as State, detail: `Runs ${j.every}` };
  });
}

function siteChecks(): Promise<Check>[] {
  const urls = ["https://bc.realestate/nanaimo", "https://chriscrump.com/", "https://fernie.homes/", ...[...PAID_SITES].filter((d) => !d.endsWith(".bc.realestate")).map((d) => `https://${d}/`)];
  return urls.map((u) => safely({ key: `site-${new URL(u).hostname}`, group: "Websites", name: new URL(u).hostname }, async () => {
    const r = await get(u);
    return r.ok ? { detail: "Loads" } : { state: "fail", detail: `Page returned ${r.status}` };
  }));
}

function serviceChecks(): Promise<Check>[] {
  const need = (k: string) => { const v = env(k); if (!v) throw new Error(`${k} is not set`); return v; };
  return [
    safely({ key: "alert-email", group: "Services", name: "Alert email address" }, async () =>
      env("ALERT_EMAIL") ? { detail: "Set" } : { state: "warn", detail: "ALERT_EMAIL is not set in Netlify, so problems are texted instead" }),
    safely({ key: "repliers", group: "Services", name: "Repliers listing feed" }, async () => {
      const r = await get(`${env("REPLIERS_BASE_URL") || "https://api.repliers.io"}/listings?resultsPerPage=1&status=A&city=Nanaimo&fields=mlsNumber`, { headers: { "REPLIERS-API-KEY": need("REPLIERS_API_KEY") } });
      if (!r.ok) return { state: "fail", detail: `Feed returned ${r.status}` };
      const j: any = await r.json();
      return (j?.listings || []).length ? { detail: "Returning listings" } : { state: "fail", detail: "Feed returned no Nanaimo listings" };
    }),
    safely({ key: "resend", group: "Services", name: "Email (Resend)" }, async () => {
      const r = await get("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${need("RESEND_API_KEY")}` } });
      const t = r.ok ? "" : await r.text(); // a send-only key is refused here but still works
      return r.ok || /restricted/i.test(t) ? { detail: "Key accepted" } : { state: "fail", detail: `Resend returned ${r.status}` };
    }),
    safely({ key: "twilio", group: "Services", name: "Texts (Twilio)" }, async () => {
      const sid = need("TWILIO_ACCOUNT_SID");
      const r = await get(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Balance.json`, { headers: { Authorization: "Basic " + Buffer.from(`${sid}:${need("TWILIO_AUTH_TOKEN")}`).toString("base64") } });
      if (r.status === 401) return { state: "fail", detail: "Twilio refused the login" };
      if (!r.ok) return { state: "warn", detail: `Couldn't read the balance (${r.status})` };
      const j: any = await r.json(), b = Number(j.balance);
      return { state: b < 2 ? "fail" : b < 10 ? "warn" : "ok", detail: `Balance ${b.toFixed(2)} ${j.currency || ""}${b < 10 ? ". Top it up." : ""}` };
    }),
    safely({ key: "anthropic", group: "Services", name: "AI (chat bot, guides)" }, async () => {
      const r = await get("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": need("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01" } });
      return r.ok ? { detail: "Key accepted" } : { state: "fail", detail: `Returned ${r.status}` };
    }),
  ];
}

export async function runChecks(opts: { seed?: boolean } = {}): Promise<Check[]> {
  const sb = db();
  const [l, j, rest] = await Promise.all([
    listingChecks(sb).catch((e): Check[] => [{ key: "listings", group: "Listings", name: "Listing refresh", state: "fail", detail: String(e?.message || e) }]),
    jobChecks(sb, !!opts.seed).catch((e): Check[] => [{ key: "jobs", group: "Scheduled jobs", name: "Job reports", state: "fail", detail: String(e?.message || e) }]),
    Promise.all([...siteChecks(), ...serviceChecks()]),
  ]);
  return [...l, ...j, ...rest];
}

export async function lastWatch(): Promise<string | null> {
  const { data } = await db().from("system_jobs").select("last_ok_at").eq("job", "system-watch").maybeSingle();
  return data?.last_ok_at || null;
}

export async function sendAlert(subject: string, lines: string[]): Promise<boolean> {
  const to = env("ALERT_EMAIL"), key = env("RESEND_API_KEY");
  if (!to || !key) return false;
  const text = [...lines, "", "https://bc.realestate/admin/system"].join("\n");
  const dom = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: `Locus system <alerts@${dom}>`, to: [to], subject, text }),
  }).catch(() => null);
  if (!r?.ok) console.error("system alert email failed", r?.status);
  return !!r?.ok;
}

// Called every 15 minutes. Emails when a problem is still there on a second look, once a day while it lasts, and when it clears.
export async function watch() {
  const sb = db();
  const checks = await runChecks({ seed: true });
  const { data, error } = await sb.from("system_alerts").select("*");
  if (error) throw new Error(`system_alerts: ${error.message}`);
  const open = new Map<string, any>((data || []).map((r: any) => [r.check_key, r]));
  const failing = checks.filter((c) => c.state === "fail"), failKeys = new Set(failing.map((c) => c.key));

  const fresh = failing.filter((c) => !open.has(c.key));
  if (fresh.length) await sb.from("system_alerts").upsert(fresh.map((c) => ({ check_key: c.key, detail: `${c.name}: ${c.detail}` })), { onConflict: "check_key" });

  const due = failing.filter((c) => { const o = open.get(c.key); return o && hoursSince(o.since) > 0.15 && (!o.emailed_at || hoursSince(o.emailed_at) >= 24); });
  const cleared = [...open.values()].filter((o) => !failKeys.has(o.check_key));
  const recovered = cleared.filter((o) => o.emailed_at);

  let sent: boolean | null = null;
  if (due.length || recovered.length) {
    const lines = [
      ...(due.length ? ["Needs a look:", ...due.map((c) => `- ${c.name}: ${c.detail}${c.last ? ` (last good run ${ago(c.last)})` : ""}`)] : []),
      ...(recovered.length ? [...(due.length ? [""] : []), "Working again:", ...recovered.map((o) => `- ${o.detail?.split(":")[0] || o.check_key}`)] : []),
    ];
    const subject = due.length ? `Locus problem: ${due.map((c) => c.name).slice(0, 3).join(", ")}${due.length > 3 ? ` +${due.length - 3}` : ""}` : "Locus: working again";
    sent = await sendAlert(subject, lines);
    if (!sent) sent = await smsChris(`${subject}\nhttps://bc.realestate/admin/system`).catch(() => false); // email is down or not set up
  }
  if (sent && due.length) await sb.from("system_alerts").update({ emailed_at: new Date().toISOString() }).in("check_key", due.map((c) => c.key));
  const drop = cleared.filter((o) => !o.emailed_at || sent).map((o) => o.check_key);
  if (drop.length) await sb.from("system_alerts").delete().in("check_key", drop);
  return { failing: failing.map((c) => c.key), alerted: sent ? due.length + recovered.length : 0 };
}
