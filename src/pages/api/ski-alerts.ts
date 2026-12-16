// ski-alerts-v1: the ski page's alert settings. POST { action: "save" | "get" | "test" | "delete", endpoint | sub, prefs, page }.
// Anonymous: a browser's push subscription is its identity. No site ids in the body (the API guard checks those).
import type { APIRoute } from "astro";
import { sbChat } from "../../lib/demoChat";
import { cleanPrefs, sendSkiTest } from "../../lib/skiAlerts";
export const prerender = false;
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  let b: any = {};
  try { b = await request.json(); } catch {}
  const action = String(b?.action || "");
  const endpoint = String(b?.endpoint || b?.sub?.endpoint || "").trim();
  if (!/^https:\/\/\S{10,1000}$/.test(endpoint)) return json({ ok: false, error: "Bad subscription" }, 400);
  const sb = sbChat();

  if (action === "get") {
    const { data } = await sb.from("ski_alert_subs").select("prefs").eq("endpoint", endpoint).maybeSingle();
    return json({ ok: !!data, prefs: data?.prefs || null });
  }
  // ski-prefs-keep-v2: the phone renewed its push registration - move the old row's picks onto the new one
  if (action === "renew") {
    const old = String(b?.old || "").trim();
    const k = b?.sub?.keys || {};
    if (!old || typeof k.p256dh !== "string" || typeof k.auth !== "string") return json({ ok: false }, 400);
    const { data } = await sb.from("ski_alert_subs").select("prefs, page_url, resort").eq("endpoint", old).maybeSingle();
    if (!data) return json({ ok: false });
    await sb.from("ski_alert_subs").upsert({ endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, prefs: data.prefs, page_url: data.page_url, resort: data.resort || "fernie", updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
    if (old !== endpoint) await sb.from("ski_alert_subs").delete().eq("endpoint", old);
    return json({ ok: true });
  }
  if (action === "delete") {
    await sb.from("ski_alert_subs").delete().eq("endpoint", endpoint);
    return json({ ok: true });
  }
  if (action === "test") {
    const { data } = await sb.from("ski_alert_subs").select("endpoint, keys, page_url").eq("endpoint", endpoint).maybeSingle();
    if (!data) return json({ ok: false, error: "Alerts aren't on for this browser" }, 404);
    return json({ ok: await sendSkiTest(sb, data) });
  }
  if (action === "save") {
    const k = b?.sub?.keys || {};
    if (typeof k.p256dh !== "string" || typeof k.auth !== "string" || k.p256dh.length > 200 || k.auth.length > 100) return json({ ok: false, error: "Bad subscription" }, 400);
    const prefs = cleanPrefs(b?.prefs);
    if (!prefs.morning && !prefs.powder && !prefs.forecast && !prefs.lifts.length && !prefs.terrain.length) return json({ ok: false, error: "Pick at least one alert" }, 400);
    const page = String(b?.page || "");
    const page_url = /^https?:\/\/[a-z0-9.:-]+(?:\/fernie)?\/ski-conditions$/i.test(page) ? page : null;
    const { data: had } = await sb.from("ski_alert_subs").select("endpoint").eq("endpoint", endpoint).maybeSingle();
    const { error } = await sb.from("ski_alert_subs").upsert(
      { endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, prefs, page_url, resort: "fernie", updated_at: new Date().toISOString() },
      { onConflict: "endpoint" }
    );
    if (error) { console.error("ski alerts save", error.message); return json({ ok: false, error: "Couldn't save, try again" }, 500); }
    return json({ ok: true, created: !had });
  }
  return json({ ok: false, error: "Unknown action" }, 400);
};
