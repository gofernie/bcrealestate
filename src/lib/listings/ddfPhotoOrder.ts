// ddf-photo-order-v2: DDF (what realtor.ca shows) decides which photos exist and their order.
// VIVA's copy of each photo is reused when it's the same picture (matched by a tiny thumbnail fingerprint),
// so existing links, floorplan tags and scans stay put. New photos use DDF's copy; deleted ones drop out.
// Results are cached per listing and only recomputed when either feed's photo list changes.
import sharp from "sharp";
import { createHash } from "node:crypto";

const CDN = "https://cdn.repliers.io/";
const full = (p: string) => (/^https?:\/\//.test(p) ? p : CDN + String(p).replace(/^\/+/, ""));
const asPath = (x: any) => String(typeof x === "string" ? x : x?.url || "");

async function fingerprint(path: string): Promise<bigint | null> {
  try {
    const u = full(path);
    const r = await fetch(u + (u.includes("?") ? "&" : "?") + "class=small", { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const px = await sharp(Buffer.from(await r.arrayBuffer())).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let h = 0n;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h = (h << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    return h;
  } catch { return null; }
}
const distance = (a: bigint, b: bigint) => { let x = a ^ b, n = 0; while (x) { x &= x - 1n; n++; } return n; };
async function pool<T>(items: T[], n: number, fn: (t: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } }));
}

export async function applyDdfPhotoOrder(opts: {
  supabase: any; listings: any[]; cities: string[]; pageSize: number;
  fetchPage: (city: string, page: number) => Promise<any[]>; maxCompute?: number;
}) {
  const { supabase, listings, cities, pageSize, fetchPage } = opts;
  const maxCompute = opts.maxCompute ?? 150;
  const ddf = new Map<string, string[]>();
  for (const city of cities) {
    for (let p = 1; p <= 100; p++) {
      const ls = await fetchPage(city, p);
      for (const l of ls) { const id = String(l?.mlsNumber || "").trim(); if (id && Array.isArray(l?.images) && l.images.length) ddf.set(id, l.images.map(asPath)); }
      if (ls.length < pageSize) break;
    }
  }
  const ids = listings.map((l) => String(l?.mlsNumber || "").trim()).filter((id) => ddf.has(id));
  const cache = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await supabase.from("listing_photo_order").select("mls_number, sig, ordered").in("mls_number", ids.slice(i, i + 300));
    for (const row of data || []) cache.set(row.mls_number, row);
  }
  const stats = { ddfListings: ddf.size, cached: 0, computed: 0, reordered: 0, keptViva: 0, deferred: 0 };
  const todo: { l: any; id: string; viva: string[]; d: string[]; sig: string }[] = [];
  for (const l of listings) {
    const id = String(l?.mlsNumber || "").trim(), d = ddf.get(id);
    if (!d) continue;
    const viva = (Array.isArray(l.images) ? l.images : []).map(asPath);
    const sig = createHash("sha1").update(JSON.stringify([d, viva])).digest("hex");
    const hit = cache.get(id);
    if (hit && hit.sig === sig) { stats.cached++; if (Array.isArray(hit.ordered)) { l.images = hit.ordered; stats.reordered++; } else stats.keptViva++; continue; }
    if (todo.length >= maxCompute) { stats.deferred++; continue; }
    todo.push({ l, id, viva, d, sig });
  }
  await pool(todo, 4, async (t) => {
    const vh: (bigint | null)[] = [], dh: (bigint | null)[] = [];
    await pool(t.viva.slice(0, 80), 8, async (p, i) => { vh[i] = await fingerprint(p); });
    await pool(t.d.slice(0, 80), 8, async (p, i) => { dh[i] = await fingerprint(p); });
    const failed = [...vh, ...dh].filter((h) => h == null).length;
    if (failed > (vh.length + dh.length) * 0.3) return; // CDN trouble: try again next refresh, don't cache
    const used = new Set<number>(); let matched = 0;
    const out = t.d.map((p, i) => {
      const h = dh[i]; let best = -1, bd = 99;
      if (h != null) vh.forEach((v, j) => { if (v != null && !used.has(j)) { const dd = distance(h, v); if (dd < bd) { bd = dd; best = j; } } });
      if (best >= 0 && bd <= 10) { used.add(best); matched++; return t.viva[best]; }
      return p;
    });
    const trustworthy = t.viva.length === 0 || matched >= Math.min(t.d.length, t.viva.length) * 0.5;
    const ordered = trustworthy ? out : null;
    await supabase.from("listing_photo_order").upsert({ mls_number: t.id, sig: t.sig, ordered, updated_at: new Date().toISOString() });
    stats.computed++;
    if (ordered) { t.l.images = ordered; stats.reordered++; } else stats.keptViva++;
  });
  return stats;
}
