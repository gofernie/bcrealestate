// week-post-v1: the "Post" job for Your week (admin Home + Monday's "Do today" email).
// Picks one thing for the agent to post: a new listing of theirs, another of theirs, one from their office, or a live guide.
// The pick stays the same all week. Done / Skip / Swap are kept in site_week_jobs. Without that table it still suggests, it just can't remember.
import { sbAdmin, todayStr } from "./crm";
import { siteBrokerage, siteAgentIds } from "./eligibleListings";
import { getListingImages } from "./agent-listings";

export type WeekPost = {
  key: string; kind: "own" | "office" | "guide" | "start";
  title: string; why: string; action: string; href: string; image: string; by: string;
  status: "open" | "done" | "skipped"; canSwap: boolean; saved: boolean;
};
type Pick = Omit<WeekPost, "status" | "canSwap" | "saved"> & { fresh?: boolean };

const COLS = "id, mls_number, address, normalized_city, normalized_area, area, price, beds, normalized_type, property_type, image_url, images, listing_brokerage, list_date:raw->>listDate, agents:raw->agents";
const DAY = 864e5;
const NEW_DAYS = 14;
const tag = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const words = (v: unknown) => String(v ?? "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
const squash = (v: unknown) => ` ${tag(v).replace(/-/g, " ")} `;

export function weekStart(today = todayStr()) {
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const minusDays = (day: string, n: number) => new Date(Date.parse(day + "T12:00:00Z") - n * DAY).toISOString().slice(0, 10);

/** Days since the real MLS list date. null = no usable date, so never call it new. */
function age(r: any, today: string): number | null {
  const m = String(r?.list_date || "").match(/^\d{4}-\d{2}-\d{2}/);
  if (!m) return null;
  const n = Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(m[0] + "T12:00:00Z")) / DAY);
  return Number.isFinite(n) && n >= -1 ? Math.max(0, n) : null;
}
const place = (r: any) => words(r.normalized_area || r.area || r.normalized_city);
const where = (r: any) => String(r.address || "").split(",")[0].trim() || place(r);
const isForSale = (r: any) => Number(r.price) >= 20000;
const listedBy = (r: any) => (Array.isArray(r.agents) ? r.agents : []).map((a: any) => String(a?.name || [a?.firstName, a?.lastName].filter(Boolean).join(" ") || "").trim()).filter(Boolean).slice(0, 2).join(" & ");
const videoHref = (siteId: string, r: any, office: boolean) => `/admin/social?site_id=${siteId}&mode=video&listing=${encodeURIComponent(String(r.id))}${office ? "&office=1" : ""}`;

/** What this agent usually sells, from their own past sales as listing agent. Used only to choose, never shown. */
async function habits(sb: any, ids: string[], today: string) {
  const none = { areas: new Set<string>(), types: new Set<string>(), mid: 0 };
  if (!ids.length) return none;
  const { data } = await sb.from("sold_listings").select("normalized_area, normalized_type, list_price").overlaps("agent_ids", ids).gte("sold_date", minusDays(today, 730)).order("sold_date", { ascending: false }).limit(40);
  const rows = data || [];
  if (!rows.length) return none;
  const prices = rows.map((r: any) => Number(r.list_price)).filter((n: number) => n > 0).sort((a: number, b: number) => a - b);
  const count = new Map<string, number>();
  for (const r of rows) { const t = tag(r.normalized_type); if (t) count.set(t, (count.get(t) || 0) + 1); }
  return {
    areas: new Set<string>(rows.map((r: any) => tag(r.normalized_area)).filter(Boolean)),
    types: new Set<string>([...count].filter(([, n]) => n / rows.length >= 0.3).map(([t]) => t)),
    mid: prices[Math.floor(prices.length / 2)] || 0,
  };
}

/** Everything the agent could post, best first. */
async function candidates(sb: any, site: any, today: string, taken: Set<string>): Promise<Pick[]> {
  const { agent, name } = await siteBrokerage(sb, site);
  const ids = [...(await siteAgentIds(sb, site, agent))];
  const out: Pick[] = [];

  // Their own listings: new ones first (real MLS list date only), then the rest
  const own = new Map<string, any>();
  await Promise.all(ids.map(async (id) => {
    const { data, error } = await sb.from("listing_rows").select(COLS).eq("status", "A").contains("raw", { agents: [{ boardAgentId: id }] }).order("listed_at", { ascending: false }).limit(30);
    if (error) console.error("week-post own:", error.message);
    for (const r of data || []) if (isForSale(r)) own.set(String(r.id), r);
  }));
  const mine = [...own.values()].map((r) => ({ r, d: age(r, today) })).sort((a, b) => (a.d ?? 9999) - (b.d ?? 9999));
  for (const { r, d } of mine.slice(0, 5)) {
    const fresh = d != null && d <= NEW_DAYS;
    out.push({
      key: `own:${r.id}`, kind: "own", fresh, action: "Make the video", href: videoHref(site.id, r, false), image: getListingImages(r)[0] || "", by: "",
      title: `A video of your ${fresh ? "new " : ""}listing at ${where(r)}`,
      why: fresh ? (d === 0 ? "It went live today." : d === 1 ? "It went live yesterday." : `It went live ${d} days ago.`) + " Your photos are ready to use." : "It's still for sale, and a fresh post puts it back in front of people.",
    });
  }

  // Their office's listings, matched by brokerage name in the site's towns (same list the social maker loads)
  const key = name.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
  if (key.length >= 3) {
    const markets = Array.isArray(site.secondary_markets) ? site.secondary_markets.map((m: any) => tag(typeof m === "string" ? m : m?.city)) : [];
    const home = tag(site.primary_city || site.city);
    const cities = new Set([home, ...markets].filter(Boolean));
    const [{ data, error }, h] = await Promise.all([
      sb.from("listing_rows").select(COLS).eq("status", "A").ilike("listing_brokerage", `%${key}%`).order("listed_at", { ascending: false }).limit(300),
      habits(sb, ids, today),
    ]);
    if (error) console.error("week-post office:", error.message);
    const office = (data || [])
      .filter((r: any) => !own.has(String(r.id)) && (!cities.size || cities.has(tag(r.normalized_city)))).slice(0, 80)
      .filter((r: any) => isForSale(r) && squash(r.listing_brokerage).includes(squash(key)) && !taken.has(`office:${r.id}`))
      .map((r: any) => {
        const photos = getListingImages(r), d = age(r, today);
        const area = h.areas.has(tag(r.normalized_area)), type = h.types.has(tag(r.normalized_type));
        const price = h.mid > 0 && Math.abs(Number(r.price) - h.mid) / h.mid <= 0.35;
        const score = (area ? 3 : 0) + (type ? 2 : 0) + (price ? 2 : 0) + (tag(r.normalized_city) === home ? 1 : 0) + (d != null && d <= 7 ? 2 : d != null && d <= 21 ? 1 : 0) + (photos.length >= 10 ? 1 : 0);
        return { r, d, photos, area, type, score };
      })
      .filter((x: any) => x.photos.length >= 5)
      .sort((a: any, b: any) => b.score - a.score || (a.d ?? 9999) - (b.d ?? 9999));
    for (const x of office.slice(0, 5)) {
      const beds = Number(x.r.beds) > 0 ? `a ${Number(x.r.beds)}-bed` : "a home";
      const reason = x.area ? `It's in ${place(x.r)}, where you've sold before.` : x.type ? "It's the kind of home you usually sell." : x.d != null && x.d <= 7 ? "It's new this week." : "A good way to stay visible between listings.";
      out.push({
        key: `office:${x.r.id}`, kind: "office", action: "Make the video", href: videoHref(site.id, x.r, true), image: x.photos[0] || "", by: listedBy(x.r),
        title: `Feature an office listing: ${beds} in ${place(x.r)}`,
        why: `${reason} Check with the listing agent before you post it.`,
      });
    }
  }

  // Their live guides
  const { data: guides } = await sb.from("guide_pages").select("id, title").eq("site_id", site.id).in("status", ["live", "published"]).order("updated_at", { ascending: false }).limit(5);
  for (const g of guides || []) out.push({
    key: `guide:${g.id}`, kind: "guide", action: "Make the post", href: `/admin/social?site_id=${site.id}&mode=post&pick=guide:${g.id}`, image: "", by: "",
    title: `Share your guide: ${String(g.title || "Untitled").trim()}`, why: "It's already on your site, so all it needs is a post.",
  });
  return out;
}

const START = (siteId: string): Pick => ({ key: "start", kind: "start", action: "Start a guide", href: `/admin/guides?site=${siteId}`, image: "", by: "", title: "Write your first local guide", why: "Pick one place you know well. Once it's live, you'll have something of your own to post." });

/** First pick not swapped away or posted lately. When everything has been swapped, start the round again. */
export function choose(list: Pick[], swapped: string[], recent: Set<string>) {
  const fresh = list.filter((c) => !recent.has(c.key));
  const pool = fresh.length ? fresh : list;
  const left = pool.filter((c) => !swapped.includes(c.key));
  if (left.length) return { pick: left[0], swapped };
  const last = swapped[swapped.length - 1];
  return { pick: pool.find((c) => c.key !== last) || pool[0] || null, swapped: last ? [last] : [] };
}

/** The Post job for this week. save:false (dry runs) never writes. */
export async function getWeekPost(siteId: string, opts: { save?: boolean; swap?: boolean } = {}): Promise<WeekPost | null> {
  const sb = sbAdmin(), today = todayStr(), week = weekStart(today);
  const { data: site } = await sb.from("sites").select("*").eq("id", siteId).maybeSingle();
  if (!site || String(site.domain || "").replace(/^www\./, "") === "bc.realestate") return null; // the portal has no one agent to post for

  const { data: rows, error } = await sb.from("site_week_jobs").select("site_id, week_start, item_key, status, swapped").eq("job", "post").gte("week_start", minusDays(week, 28)).limit(5000);
  const saved = !error;
  const row: any = (rows || []).find((r: any) => r.site_id === siteId && r.week_start === week) || null;
  const status = (row?.status || "open") as WeekPost["status"];
  const recent = new Set<string>((rows || []).filter((r: any) => r.site_id === siteId && r.week_start !== week && r.status === "done").map((r: any) => String(r.item_key)));
  const taken = new Set<string>((rows || []).filter((r: any) => r.site_id !== siteId && r.week_start === week).map((r: any) => String(r.item_key)));

  const list = await candidates(sb, site, today, taken);
  let swapped: string[] = Array.isArray(row?.swapped) ? row.swapped.map(String) : [];
  let pick: Pick | null = null;
  if (row?.item_key && !opts.swap) pick = list.find((c) => c.key === row.item_key) || null;
  // a brand new listing of theirs takes over from anything else, unless they already swapped it away
  if (pick && status === "open" && !pick.fresh && list.some((c) => c.fresh && !swapped.includes(c.key) && !recent.has(c.key))) pick = null;
  if (status !== "open" && !pick) pick = { ...START(siteId), key: String(row.item_key || "start"), title: "This week's post", why: "" };
  if (!pick) {
    if (opts.swap && row?.item_key) swapped = [...swapped.filter((k) => k !== row.item_key), String(row.item_key)];
    const c = choose(list, swapped, recent);
    pick = c.pick || START(siteId); swapped = c.swapped;
  }
  if (saved && opts.save !== false && status === "open" && (row?.item_key !== pick.key || opts.swap)) {
    const { error: e } = await sb.from("site_week_jobs").upsert({ site_id: siteId, week_start: week, job: "post", item_key: pick.key, status: "open", swapped, updated_at: new Date().toISOString() }, { onConflict: "site_id,week_start,job" });
    if (e) console.error("week-post save:", e.message);
  }
  return { ...pick, status, canSwap: list.length > 1, saved };
}

export async function setWeekPost(siteId: string, action: "done" | "skip" | "undo" | "swap"): Promise<string> {
  const job = await getWeekPost(siteId, { swap: action === "swap" });
  if (!job) return "There's no post job for this site.";
  if (!job.saved) return "Run the site_week_jobs SQL in Supabase first.";
  if (action === "swap") return "";
  const status = action === "done" ? "done" : action === "skip" ? "skipped" : "open";
  const { error } = await sbAdmin().from("site_week_jobs").update({ status, updated_at: new Date().toISOString() }).eq("site_id", siteId).eq("week_start", weekStart()).eq("job", "post");
  return error ? error.message : "";
}
