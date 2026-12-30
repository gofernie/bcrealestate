// daily-home-v1: "New home every day" for the Featured home setting (saved as the word "daily" in place of an MLS number).
// Picks one active home for the day, the same one for every visitor, and never the same one two days running if there's a choice.
import { notReallyMobile } from "./listingKind";
export const DAILY = "daily";
export const isDaily = (v: unknown) => String(v || "").trim().toLowerCase() === DAILY;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
const dayKey = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" });

/** The day's pick from a list of ids. Ranking by hash means a home selling only changes the day it was picked for. */
export function pickForDay(ids: string[], seed: string, now = Date.now()): string {
  const best = (day: string, skip = "") => { let top = "", score = -1; for (const id of ids) { if (id === skip) continue; const h = hash(`${day}|${seed}|${id}`); if (h > score) { score = h; top = id; } } return top; };
  return ids.length < 2 ? ids[0] || "" : best(dayKey(now), best(dayKey(now - 864e5)));
}

/** Rows: { mls_number, price, address, normalized_type, image_url }. Only homes with a price and a photo can be picked. */
export function dailyHome(rows: any[], seed: string, now = Date.now()): string {
  const ok = (rows || []).filter((r) => r?.mls_number && Number(r.price) > 20000 && String(r.image_url || "").trim() && !/placehold/i.test(r.image_url) && !(String(r.normalized_type) === "mobile" && notReallyMobile(r.mls_number, r.address)));
  const homes = ok.filter((r) => String(r.normalized_type || "") !== "land");
  return pickForDay((homes.length ? homes : ok).map((r) => String(r.mls_number)), seed, now);
}
