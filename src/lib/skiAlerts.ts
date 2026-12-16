// ski-alerts-v2 (real-content test, resort named in every alert); ski-alerts-v1: push alerts for the Fernie ski conditions page (Web Push, same VAPID keys as the chat app).
// Subscriptions: ski_alert_subs (anonymous, one row per browser). Last seen feed: ski_alert_state.
// runSkiAlerts() is called every 5 minutes (netlify/functions/ski-alerts-schedule.mts) and sends:
//   morning report / powder alert - once a day, when the resort posts today's snow numbers (before noon)
//   lift opens / bowl opens        - when it goes from closed to open, at most once per lift or bowl per day
//   lift-closes-v1 (opt-in 'closes'): a picked lift/bowl closes or goes on hold between 9:30am and 3:30pm, and when it reopens
// @ts-ignore (web-push ships no types)
import * as webpushNs from "web-push";
const webpush: any = (webpushNs as any).default || webpushNs;
import { env, sbChat } from "./demoChat";
import { skiFernieReport } from "./skiFernie";
import type { SkiReport } from "./skiFernie";
import { weatherFernie } from "./weatherFernie";

const TZ = "America/Edmonton";
const DEFAULT_PAGE = "https://bc.realestate/fernie/ski-conditions";
const SOURCE = "From the Fernie Alpine Resort snow report.";
export const POWDER_STEPS = [0, 5, 10, 15, 20, 30];
export type SkiPrefs = { morning: boolean; powder: number; forecast: number; closes: boolean; lifts: string[]; terrain: string[] };

export function cleanPrefs(p: any): SkiPrefs {
  const list = (v: any) => (Array.isArray(v) ? [...new Set(v.map((x: any) => String(x || "").trim().slice(0, 60)).filter(Boolean))].slice(0, 20) as string[] : []);
  const powder = Number(p?.powder) || 0;
  const forecast = Number(p?.forecast) || 0; // forecast-powder-v1: evening heads-up when this much snow is forecast by 9am
  return { morning: p?.morning === true, closes: p?.closes === true, powder: POWDER_STEPS.includes(powder) ? powder : 0, forecast: POWDER_STEPS.includes(forecast) ? forecast : 0, lifts: list(p?.lifts), terrain: list(p?.terrain) };
}

let ready: boolean | null = null;
function setup() {
  if (ready !== null) return ready;
  const pub = env("PUBLIC_VAPID_KEY"), priv = env("VAPID_PRIVATE_KEY");
  if (!pub || !priv) { console.error("ski alerts: VAPID keys missing"); return (ready = false); }
  webpush.setVapidDetails(env("VAPID_SUBJECT") || "https://bc.realestate", pub, priv);
  return (ready = true);
}

type Msg = { title: string; body: string; tag: string; ttl: number };
async function send(sb: any, s: any, msg: Msg) {
  try {
    await webpush.sendNotification(
      { endpoint: s.endpoint, keys: s.keys },
      JSON.stringify({ title: msg.title, body: msg.body.slice(0, 240), tag: msg.tag, url: s.page_url || DEFAULT_PAGE }),
      { TTL: msg.ttl, urgency: msg.tag === "ski-open" || msg.tag === "test" ? "high" : "normal" }
    );
    return true;
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("ski_alert_subs").delete().eq("endpoint", s.endpoint);
    else console.error("ski push failed", e?.statusCode, e?.body || e?.message);
    return false;
  }
}

// ski-alerts-v2: the test shows real conditions (generic "alerts are on" text gets flagged as spam by Chrome on Android)
export async function sendSkiTest(sb: any, s: any) {
  if (!setup()) return false;
  const r = await skiFernieReport();
  if (!r.ok) return send(sb, s, { title: "Fernie Alpine Resort", body: "The resort's snow report isn't reachable right now. Conditions will show here when it's back.", tag: "test", ttl: 600 });
  const snow = num(r.snow.last24);
  const runs = r.runsOpen ? `, ${r.runsOpen} runs open` : "";
  return send(sb, s, {
    title: `Fernie right now: ${r.liftsOpen} of ${r.lifts.length} lifts open`,
    body: `${snow} cm new in 24 hrs${runs}. ${SOURCE}`,
    tag: "test",
    ttl: 600,
  });
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "DECEMBER 15, 2026 | 7:32am" -> "2026-12-15" */
function stampDate(s: string) {
  const t = String(s || "").toLowerCase();
  const iso = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  const m = t.match(/([a-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  const mi = m ? MONTHS.indexOf(m[1]) : -1;
  return m && mi > -1 ? m[3] + "-" + String(mi + 1).padStart(2, "0") + "-" + m[2].padStart(2, "0") : "";
}
function localNow() {
  const d = new Date();
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(d));
  const minute = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, minute: "2-digit" }).format(d));
  return { date, hour, minute };
}
const joinNames = (a: string[]) => (a.length <= 1 ? a[0] || "" : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const num = (v: string) => Number(String(v || "").replace(/[^\d.-]/g, "")) || 0;

type Snap = { lifts: Record<string, string>; bowls: Record<string, number>; notified: Record<string, string> };
const snapOf = (r: SkiReport, notified: Record<string, string>): Snap => ({
  lifts: Object.fromEntries(r.lifts.map((l) => [l.name, l.state])),
  bowls: Object.fromEntries(r.bowls.map((b) => [b.name, b.runs.filter((x) => x.state === "open").length])),
  notified,
});

export async function runSkiAlerts(opts: { dry?: boolean; force?: string } = {}) {
  const log: string[] = [];
  const r = await skiFernieReport();
  if (!r.ok) return { log: ["feed not reachable, nothing sent"] };
  const sb = sbChat();
  const { date: today, hour, minute } = localNow();
  const { data: state } = await sb.from("ski_alert_state").select("*").eq("resort", "fernie").maybeSingle();
  const prev: Snap | null = state?.snapshot || null;
  const notified: Record<string, string> = {};
  for (const [k, v] of Object.entries(prev?.notified || {})) if (String(v).startsWith(today)) notified[k] = v as string; // lift-closes-v1: some values are date + time

  const liftsOpened = prev ? r.lifts.filter((l) => l.state === "open" && prev.lifts[l.name] !== "open" && notified["lift:" + l.name] !== today).map((l) => l.name) : [];
  const bowlsOpened: { name: string; runs: string[] }[] = [];
  if (prev) for (const b of r.bowls) {
    const open = b.runs.filter((x) => x.state === "open");
    if (open.length && !((prev.bowls || {})[b.name] > 0) && notified["bowl:" + b.name] !== today) bowlsOpened.push({ name: b.name, runs: open.map((x) => x.name) });
  }
  // lift-closes-v1: closes / holds during the ski day (not the normal end-of-day close), and reopenings after one we reported.
  // A lift that flickers between hold and open only re-alerts a close after 20 minutes.
  const mins = hour * 60 + minute, skiDay = mins >= 9 * 60 + 30 && mins < 15 * 60 + 30;
  const closedAt = (k: string) => Number(String(notified[k] || "").split(" ")[1]) || 0;
  const recentClose = (k: string) => Date.now() - closedAt(k) < 20 * 60000;
  const liftsClosed = prev && skiDay ? r.lifts.filter((l) => l.state !== "open" && prev.lifts[l.name] === "open" && !recentClose("closed:lift:" + l.name)) : [];
  const liftsReopened = prev ? r.lifts.filter((l) => l.state === "open" && prev.lifts[l.name] !== "open" && notified["closed:lift:" + l.name]).map((l) => l.name) : [];
  const bowlsClosed = prev && skiDay ? r.bowls.filter((b) => !b.runs.some((x) => x.state === "open") && (prev.bowls || {})[b.name] > 0 && !recentClose("closed:bowl:" + b.name)).map((b) => b.name) : [];
  const bowlsReopened = prev ? r.bowls.filter((b) => b.runs.some((x) => x.state === "open") && !((prev.bowls || {})[b.name] > 0) && notified["closed:bowl:" + b.name]).map((b) => b.name) : [];
  const snowToday = stampDate(r.updated.snow) === today;
  const morningDue = opts.force === "morning" || (snowToday && hour >= 5 && hour < 12 && state?.morning_sent_on !== today);
  // forecast-powder-v1: once each evening (6-9pm local), a heads-up for people whose forecast threshold is met by 9am tomorrow
  const forecastDue = opts.force === "forecast" || (hour >= 18 && hour < 21 && notified["forecast"] !== today);
  const wx = forecastDue ? await weatherFernie() : null;
  const snowComing = wx && wx.ok ? Math.round(wx.snowBy9am) : 0;
  log.push(`local ${today} ${hour}h; snow stamp ${r.updated.snow}; morning due: ${morningDue}; lifts opened: ${liftsOpened.join(", ") || "-"}; bowls opened: ${bowlsOpened.map((b) => b.name).join(", ") || "-"}; forecast due: ${forecastDue} (${snowComing} cm by 9am); closed: ${[...liftsClosed.map((l) => l.name), ...bowlsClosed].join(", ") || "-"}; reopened: ${[...liftsReopened, ...bowlsReopened].join(", ") || "-"}${prev ? "" : " (first run, saving baseline)"}`);

  let sent = 0, matched = 0;
  const changes = liftsClosed.length + liftsReopened.length + bowlsClosed.length + bowlsReopened.length;
  if ((morningDue || liftsOpened.length || bowlsOpened.length || changes || (forecastDue && snowComing >= 5)) && (opts.dry || setup())) {
    const { data: subs } = await sb.from("ski_alert_subs").select("endpoint, keys, prefs, page_url").eq("resort", "fernie").range(0, 9999);
    const snow24 = num(r.snow.last24);
    const lifts = `${r.liftsOpen} of ${r.lifts.length} lifts`;
    const runs = r.runsOpen ? ` and ${r.runsOpen} runs` : "";
    const jobs: { s: any; msg: Msg }[] = [];
    for (const s of subs || []) {
      const p = cleanPrefs(s.prefs);
      const parts: { title: string; body: string }[] = [];
      let morning = false;
      if (morningDue) {
        if (p.powder && snow24 >= p.powder) { morning = true; parts.push({ title: `Fernie powder: ${snow24} cm new`, body: `${snow24} cm in the last 24 hrs. ${lifts}${runs} open.` }); }
        else if (p.morning) {
          morning = true;
          const temp = r.tempUpper.high ? `, ${r.tempUpper.high}\u00b0C up top` : "";
          parts.push({ title: snow24 ? `Fernie this morning: ${snow24} cm new` : "Fernie this morning", body: `${lifts}${runs} open. Upper mountain ${(r.surfaceUpper || "-").toLowerCase()}${temp}.` });
        }
      }
      let evening = false;
      if (forecastDue && p.forecast && snowComing >= p.forecast) {
        evening = true;
        const tonight = wx && wx.days[1] ? ` Tomorrow ${wx.days[1].label.toLowerCase()}, high ${wx.days[1].hi}\u00b0C up top.` : "";
        parts.push({ title: `Powder coming: ${snowComing} cm forecast by morning`, body: `The forecast calls for about ${snowComing} cm on the mountain by 9am.${tonight} Forecast, not a promise; the morning report will confirm.` });
      }
      const myLifts = liftsOpened.filter((n) => p.lifts.includes(n));
      if (myLifts.length) parts.push({ title: `Fernie: ${joinNames(myLifts)} ${myLifts.length === 1 ? "is" : "are"} open`, body: `${lifts} running now.` });
      const myBowls = bowlsOpened.filter((b) => p.terrain.includes(b.name));
      // lift-closes-v1
      if (p.closes) {
        const shut = liftsClosed.filter((l) => p.lifts.includes(l.name));
        const held = shut.filter((l) => l.state === "hold"), down = shut.filter((l) => l.state !== "hold");
        const why = held.map((l) => l.status).filter(Boolean)[0];
        if (held.length) parts.push({ title: `Fernie: ${joinNames(held.map((l) => l.name))} ${held.length === 1 ? "is" : "are"} on hold`, body: why ? `Resort says: ${why.toLowerCase()}.` : "Stopped for now." });
        if (down.length) parts.push({ title: `Fernie: ${joinNames(down.map((l) => l.name))} ${down.length === 1 ? "has" : "have"} closed`, body: `${lifts} still running.` });
        const back = liftsReopened.filter((n) => p.lifts.includes(n) && !myLifts.includes(n));
        if (back.length) parts.push({ title: `Fernie: ${joinNames(back)} ${back.length === 1 ? "is" : "are"} open again`, body: `${lifts} running now.` });
        const bShut = bowlsClosed.filter((n) => p.terrain.includes(n)), bBack = bowlsReopened.filter((n) => p.terrain.includes(n));
        if (bShut.length) parts.push({ title: `Fernie: ${joinNames(bShut)} ${bShut.length === 1 ? "has" : "have"} closed`, body: "No runs open there right now." });
        if (bBack.length) parts.push({ title: `Fernie: ${joinNames(bBack)} ${bBack.length === 1 ? "is" : "are"} open again`, body: "Runs open there again." });
      }
      if (myBowls.length) parts.push({ title: `Fernie: ${joinNames(myBowls.map((b) => b.name))} ${myBowls.length === 1 ? "is" : "are"} open`, body: "Open now: " + myBowls.flatMap((b) => b.runs).slice(0, 6).join(", ") + "." });
      if (!parts.length) continue;
      matched++;
      const body = parts.map((x, i) => (i === 0 ? x.body : x.title.replace(/^Fernie:\s*/, "") + ". " + x.body)).join(" ") + (evening && parts.length === 1 ? " Forecast by Open-Meteo." : " " + SOURCE);
      jobs.push({ s, msg: { title: parts[0].title, body, tag: evening && parts.length === 1 ? "ski-forecast" : morning && parts.length === 1 ? "ski-morning" : "ski-open", ttl: morning || evening ? 6 * 3600 : 2 * 3600 } });
    }
    if (opts.dry) log.push(...jobs.slice(0, 20).map((j) => `would send: ${j.msg.title} | ${j.msg.body}`));
    else for (let i = 0; i < jobs.length; i += 25) {
      const ok = await Promise.all(jobs.slice(i, i + 25).map((j) => send(sb, j.s, j.msg)));
      sent += ok.filter(Boolean).length;
    }
    log.push(`subscribers: ${(subs || []).length}; matched: ${matched}; sent: ${sent}`);
  }

  if (!opts.dry) {
    for (const n of liftsOpened) notified["lift:" + n] = today;
    for (const b of bowlsOpened) notified["bowl:" + b.name] = today;
    // lift-closes-v1: remember reported closes (with the time, for the 20-minute flicker guard); a reopen clears it
    const stamp = today + " " + Date.now();
    for (const l of liftsClosed) notified["closed:lift:" + l.name] = stamp;
    for (const n of bowlsClosed) notified["closed:bowl:" + n] = stamp;
    for (const n of liftsReopened) delete notified["closed:lift:" + n];
    for (const n of bowlsReopened) delete notified["closed:bowl:" + n];
    if (forecastDue && opts.force !== "forecast") notified["forecast"] = today;
    const { error: stateErr } = await sb.from("ski_alert_state").upsert({
      resort: "fernie",
      snapshot: snapOf(r, notified),
      morning_sent_on: morningDue && opts.force !== "morning" ? today : state?.morning_sent_on || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "resort" });
    // ski-state-err-v1: without a saved snapshot every run is a "first run" and no lift/terrain alert can ever fire - say so loudly
    if (stateErr) { console.error("ski_alert_state save failed", stateErr.message); log.push("STATE SAVE FAILED: " + stateErr.message); }
  }
  return { log, sent, matched };
}
