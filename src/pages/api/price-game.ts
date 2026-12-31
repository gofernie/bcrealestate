// price-game-v1: daily "Price Check" game API.
// GET  ?city=fernie                          -> today's 5 homes (no prices)
// POST {action:"guess", city, day, index, guess, player} -> list price + crowd guesses for that home
// POST {action:"summary", city, day, player}            -> average miss + "closer than X% of players"
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
export const prerender = false;

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const sb = () => createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

const HOMES_PER_DAY = 5;
const LAUNCH_DAY = "2026-12-10";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver" }).format(new Date());
const gameNumber = (day: string) => Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / 86400000) + 1;
const cleanCity = (v: any) => String(v || "nanaimo").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "nanaimo";
const cityLabel = (c: string) => c.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
const cleanPlayer = (v: any) => (/^[a-z0-9-]{8,64}$/i.test(String(v || "")) ? String(v) : "");

// --- listing helpers (same fallbacks as /api/home-listings) ---
const imageUrl = (value: any): string => {
  if (!value) return "";
  const raw = typeof value === "string" ? value.trim()
    : String(value.highRes || value.high_res || value.mediumRes || value.medium_res || value.lowRes || value.low_res || value.url || value.src || value.href || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `https://cdn.repliers.io${raw}`;
  if (/^(vreb|crea2)\//i.test(raw)) return `https://cdn.repliers.io/${raw}`;
  return raw;
};
const toItems = (v: any): any[] => {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    const t = v.trim();
    if (t.startsWith("[") || t.startsWith("{")) { try { return toItems(JSON.parse(t)); } catch { return [t]; } }
    return t ? [t] : [];
  }
  return [v];
};
const imagesOf = (l: any) => Array.from(new Set([
  l.image_url, l.image, l.photo, ...toItems(l.images), ...toItems(l.photo_urls), ...toItems(l.photos),
  ...toItems(l.raw?.images), ...toItems(l.raw?.photo_urls), ...toItems(l.raw?.photos),
].map(imageUrl).filter(Boolean)));
const titleCase = (s: string) => s.replace(/[_-]+/g, " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());

const toHome = (l: any) => {
  const lotSqft = Number(l.lot_size_sqft || 0) || Math.round(Number(l.lot_size_acres || 0) * 43560);
  return {
    price: Math.round(Number(l.price || 0)),
    mls: String(l.mls_number || ""),
    beds: Number(l.beds || l.bedrooms || l.details?.numBedrooms || 0) || null,
    baths: Number(l.baths || l.bathrooms || l.details?.numBathrooms || 0) || null,
    sqft: Number(String(l.sqft || l.square_feet || l.details?.sqft || "").replace(/[^\d.]/g, "")) || null,
    type: titleCase(String(l.normalized_type || l.property_type || "Home")),
    area: titleCase(String(l.normalized_area || l.area || "").replace(/^(se|sw|ne|nw|pq|na|sk|co|pa|vi|cr|cv|du|isl|gi)\s+/i, "")),
    year: Number(l.year_built || l.details?.yearBuilt || 0) || null,
    lot: !lotSqft ? "" : lotSqft > 10890 ? `${(lotSqft / 43560).toLocaleString("en-CA", { maximumFractionDigits: 2 })} acres` : `${lotSqft.toLocaleString("en-CA")} sq ft`,
    images: imagesOf(l).slice(0, 10),
    listedAt: String(l.listed_at || ""),
  };
};

// Pick 5 homes spread across the city's price range (one from each price band), in random order.
const pickHomes = (rows: any[]) => {
  const pool = rows.map(toHome).filter((h) => h.price >= 75000 && h.price <= 20000000 && h.images.length >= 3)
    .sort((a, b) => a.price - b.price);
  if (pool.length < HOMES_PER_DAY) return null;
  const picks = [];
  for (let b = 0; b < HOMES_PER_DAY; b++) {
    const lo = Math.floor((b * pool.length) / HOMES_PER_DAY), hi = Math.floor(((b + 1) * pool.length) / HOMES_PER_DAY);
    picks.push(pool[lo + Math.floor(Math.random() * Math.max(1, hi - lo))]);
  }
  return picks.sort(() => Math.random() - 0.5);
};

const GV_CITIES = ["victoria", "victoria west", "saanich", "oak bay", "esquimalt", "view royal", "colwood", "langford", "highlands", "metchosin", "sooke", "central saanich", "north saanich", "sidney"];
const SOURCES: Record<string, { cities: string[]; areaPrefix?: string }> = {
  "saanich-east": { cities: ["saanich"], areaPrefix: "se " },
  "saanich-west": { cities: ["saanich"], areaPrefix: "sw " },
  "greater-victoria": { cities: GV_CITIES },
  comox: { cities: ["comox", "courtenay", "cumberland", "black creek", "merville", "union bay", "fanny bay", "royston", "denman island"] },
};

const getRound = async (db: any, day: string, city: string) => {
  const found = await db.from("price_game_rounds").select("homes").eq("day", day).eq("city", city).maybeSingle();
  if (found.data?.homes) return found.data.homes as any[];
  // Same city mapping as the homes pages: Saanich East/West are "saanich" rows split by SE/SW area prefix, etc.
  const src = SOURCES[city];
  const keys = src ? src.cities : Array.from(new Set([city, city.replace(/-/g, " ")]));
  const { data: rawRows, error } = await db.from("listing_rows").select("*").eq("status", "A").in("normalized_city", keys).limit(src ? 3000 : 1000);
  if (error) throw new Error(error.message);
  const data = (rawRows || []).filter((r: any) => !src?.areaPrefix || String(r.normalized_area || "").toLowerCase().startsWith(src.areaPrefix));
  // Prefer homes listed 7+ days ago (less familiar, harder to look up); fall back to everything if too few.
  const cutoff = Date.now() - 7 * 86400000;
  const older = (data || []).filter((r: any) => Date.parse(r.listed_at || r.created_at || "") < cutoff);
  const picked = pickHomes(older) || pickHomes(data || []);
  if (!picked) return null;
  const homes = picked;
  // ignoreDuplicates: if two players start the day at once, both end up with whichever round was saved first.
  const saved = await db.from("price_game_rounds").upsert({ day, city, homes }, { onConflict: "day,city", ignoreDuplicates: true });
  if (saved.error) throw new Error(`Couldn't save today's round: ${saved.error.message}`);
  const again = await db.from("price_game_rounds").select("homes").eq("day", day).eq("city", city).maybeSingle();
  if (!again.data?.homes) throw new Error(`Round didn't save: ${again.error?.message || "no row"}`);
  return again.data.homes as any[];
};

export const GET: APIRoute = async ({ url }) => {
  const city = cleanCity(url.searchParams.get("city"));
  const day = today();
  try {
    const homes = await getRound(sb(), day, city);
    if (!homes) return json({ error: `Not enough homes listed in ${cityLabel(city)} right now to play.` }, 404);
    return json({ day, number: gameNumber(day), city, cityLabel: cityLabel(city), homes: homes.map(({ price, mls, ...rest }) => rest) });
  } catch (e: any) {
    console.error("price-game GET", e?.message);
    return json({ error: import.meta.env.DEV ? e?.message : "Couldn't load today's homes. Try again in a minute." }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const b: any = await request.json().catch(() => ({}));
  const city = cleanCity(b.city);
  const day = String(b.day || "");
  const player = cleanPlayer(b.player);
  if (!player || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: "Bad request" }, 400);
  const db = sb();

  if (b.action === "guess") {
    const index = Number(b.index);
    const guess = Math.round(Number(b.guess));
    if (!Number.isInteger(index) || index < 0 || index >= HOMES_PER_DAY) return json({ error: "Bad home" }, 400);
    if (!Number.isFinite(guess) || guess < 10000 || guess > 50000000) return json({ error: "Enter a price between $10K and $50M." }, 400);
    const { data: round } = await db.from("price_game_rounds").select("homes").eq("day", day).eq("city", city).maybeSingle();
    const actual = Number(round?.homes?.[index]?.price || 0);
    const mls = String(round?.homes?.[index]?.mls || "");
    if (!actual) return json({ error: "That round has ended." }, 404);

    // Only today's guesses count toward the crowd; a stale tab still gets its answer.
    if (day === today()) {
      await db.from("price_game_guesses").upsert(
        { day, city, home_index: index, player, guess, actual, pct_off: Math.abs(guess - actual) / actual },
        { onConflict: "day,city,home_index,player", ignoreDuplicates: true });
    }
    const { data: rows } = await db.from("price_game_guesses").select("guess, player").eq("day", day).eq("city", city).eq("home_index", index).limit(5000);
    const mine = (rows || []).find((r: any) => r.player === player);
    const crowd = (rows || []).map((r: any) => Number(r.guess));
    const sorted = [...crowd].sort((x, y) => x - y);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
    // The listing link is only handed out after the guess, so it can't be used to look up the price.
    const url = mls ? `/${city}/listing/${encodeURIComponent(mls)}` : "";
    return json({ actual, guess: mine ? Number(mine.guess) : guess, crowd, median, url });
  }

  if (b.action === "summary") {
    const { data: rows } = await db.from("price_game_guesses").select("player, pct_off").eq("day", day).eq("city", city).limit(50000);
    const byPlayer = new Map<string, number[]>();
    for (const r of rows || []) byPlayer.set(r.player, [...(byPlayer.get(r.player) || []), Number(r.pct_off)]);
    const avgs = new Map<string, number>();
    for (const [p, list] of byPlayer) if (list.length === HOMES_PER_DAY) avgs.set(p, list.reduce((s, v) => s + v, 0) / list.length);
    const mineAvg = avgs.get(player);
    if (mineAvg == null) return json({ players: avgs.size, beatPct: null });
    const others = [...avgs.entries()].filter(([p]) => p !== player).map(([, v]) => v);
    const beatPct = others.length ? Math.round((others.filter((v) => v > mineAvg).length / others.length) * 100) : null;
    return json({ players: avgs.size, beatPct });
  }

  // Testing only: wipe today's round and guesses for this city so a fresh set of homes is picked. Never works on the live site.
  if (b.action === "reset") {
    if (!import.meta.env.DEV) return json({ error: "Not available" }, 404);
    await db.from("price_game_guesses").delete().eq("day", day).eq("city", city);
    await db.from("price_game_rounds").delete().eq("day", day).eq("city", city);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
};
