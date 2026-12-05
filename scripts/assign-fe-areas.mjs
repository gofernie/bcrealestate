// cma-fe-areas-v2: put each Fernie sale in cma_sales into its neighbourhood, using the area_boundaries polygons
// and the Xposure lat/lng (data/cma-fernie/fernie_coords.csv). Sub Area becomes "Fe <Area Name>" (e.g. "Fe Ridgemont").
// Sales outside every polygon keep their Xposure area, except Xposure "Ski Hill Area" -> "Fe Fernie Alpine Resort".
// Usage:
//   node --env-file=.env scripts/assign-fe-areas.mjs --dry-run   (counts only)
//   node --env-file=.env scripts/assign-fe-areas.mjs             (write)
// Re-run after every Fernie import: import-cma-sales.mjs resets Sub Area to the Xposure value.
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';

const dryRun = process.argv.includes('--dry-run');
const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
const sb = createClient(url, key, { auth: { persistSession: false } });

// 1. coordinates by MLS number
const coords = new Map();
for (const r of parse(fs.readFileSync('data/cma-fernie/fernie_coords.csv', 'utf8'), { columns: true, skip_empty_lines: true })) {
  const lat = Number(r.lat), lng = Number(r.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) coords.set(String(r.mls), [lng, lat]);
}

// 2. Fernie polygons (one per slug)
const { data: polys, error: pe } = await sb.from('area_boundaries').select('area_slug, area_name, polygon_geojson').eq('city', 'fernie');
if (pe) throw new Error(pe.message);
const rings = (g) => {
  if (typeof g === 'string') g = JSON.parse(g);
  if (!g) return [];
  if (g.type === 'Feature') g = g.geometry;
  if (g.type === 'FeatureCollection') return g.features.flatMap((f) => rings(f));
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map((p) => p[0]);
  return [];
};
const areas = [], seen = new Set();
for (const p of polys || []) {
  if (seen.has(p.area_slug)) continue; seen.add(p.area_slug);
  const rs = rings(p.polygon_geojson); if (rs.length) areas.push({ slug: p.area_slug, name: p.area_name, rs });
}
const inside = ([x, y], ring) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
console.log(`${areas.length} Fernie polygons: ${areas.map((a) => a.name).join(', ')}`);

// 3. Fe sales
const sales = [];
for (let a = 0; ; a += 1000) {
  const { data, error } = await sb.from('cma_sales').select('mls_no, sub_area').ilike('sub_area', 'Fe %').range(a, a + 999);
  if (error) throw new Error(error.message);
  sales.push(...data); if (data.length < 1000) break;
}

// 4. assign
const next = new Map(), tally = {}, multi = [];
for (const s of sales) {
  const pt = coords.get(String(s.mls_no));
  let target = null;
  if (pt) {
    const hits = areas.filter((a) => a.rs.some((r) => inside(pt, r)));
    if (hits.length > 1) multi.push(`${s.mls_no}: ${hits.map((h) => h.name).join(' + ')}`);
    if (hits.length) target = `Fe ${hits[0].name}`;
  }
  if (!target) target = s.sub_area === 'Fe Ski Hill Area' ? 'Fe Fernie Alpine Resort' : s.sub_area;
  tally[`${s.sub_area} -> ${target}`] = (tally[`${s.sub_area} -> ${target}`] || 0) + 1;
  if (target !== s.sub_area) (next.get(target) || next.set(target, []).get(target)).push(s.mls_no);
}
console.log(`${sales.length} Fe sales, ${sales.filter((s) => coords.has(String(s.mls_no))).length} with coordinates`);
console.table(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([move, n]) => ({ move, n })));
if (multi.length) console.log(`${multi.length} sales sit in more than one polygon (first one wins), e.g.\n${multi.slice(0, 5).join('\n')}`);
if (dryRun) { console.log('Dry run, nothing written.'); process.exit(0); }

for (const [sub_area, ids] of next) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await sb.from('cma_sales').update({ sub_area }).in('mls_no', ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
}
console.log(`Done. ${[...next.values()].reduce((n, a) => n + a.length, 0)} sales moved.`);
