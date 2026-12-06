// cma-asking-v1: rebuild weekly asking-market history (market_ticks, backfilled=true) from the Matrix exports in cma_sales.
//   node --env-file=.env scripts/backfill-cma-asking.mjs nanaimo Na --dry-run     compare with Nanaimo's existing old ticks
//   node --env-file=.env scripts/backfill-cma-asking.mjs parksville PQ --dry-run  preview
//   node --env-file=.env scripts/backfill-cma-asking.mjs parksville PQ            write (only weeks before the feed's ticks start)
//   node --env-file=.env scripts/backfill-cma-asking.mjs parksville PQ --replace-before=2024-09-01 [--dry-run]
//     cma-asking-v3: replace thin estimated weeks before that date, spliced so the level joins the full-market history after it
// A listing is on the market from Date Listed until it goes firm (Date Pending). Asking price = original price for the
// first half of its time on market, then the final list price. Only sold listings are in the exports, so this reads lower
// than a full rebuild would (unsold listings tend to be priced higher); the dry run shows by how much.
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';
// cma-asking-fe-v1: --extra=<csv> adds unsold listings (expired/cancelled/active: date_listed, date_off, price_original,
// price_list, fin_sqft_total, property_sub_type, sub_area, lat, lng), so the rebuild covers the whole market, not sold-only.
// Points inside the city's area_boundaries polygons get that neighbourhood, like assign-fe-areas.mjs does for sales.
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const [cityKey, prefix] = args.filter(a => !a.startsWith('--'));
const FROM = (args.find(a => a.startsWith('--from=')) || '--from=2016-01-03').slice(7);
const EXTRA = (args.find(a => a.startsWith('--extra=')) || '').slice(8) || null;
const RATIO_DEFAULT = Number((args.find(a => a.startsWith('--ratio-default=')) || '').slice(16)) || null; // cma-asking-fe-v3: splice ratio for tickers without enough live weeks
const SMOOTH = Number((args.find(a => a.startsWith('--smooth=')) || '--smooth=0').slice(9)) || 0; // cma-asking-fe-v2: centred rolling median over N weeks (odd), for thin markets
const REPLACE_BEFORE = (args.find(a => a.startsWith('--replace-before=')) || '').slice(17) || null;
const sb = createClient(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function all(build) { const out = []; for (let a = 0; ; a += 1000) { const { data, error } = await build(a, a + 999); if (error) throw new Error(error.message); out.push(...data); if (data.length < 1000) return out; } }
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return null; const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const slug = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const DAY = 86400000, t = d => Date.parse(String(d).slice(0, 10) + 'T00:00:00Z'), iso = ms => new Date(ms).toISOString().slice(0, 10);
const FAMILY = {
  'Single Family Detached': ['house', 'single-family', 'detached'], 'Condo Apartment': ['condo', 'apartment'],
  'Row/Townhouse': ['townhouse', 'townhome'], 'Manufactured Home': ['mobile', 'manufactured', 'mobile-home'],
  'Land': ['land', 'lot', 'lots'], 'Half Duplex': ['duplex', 'half-duplex', 'multi'], 'Full Duplex': ['duplex', 'multi'],
  'Triplex': ['multi'], 'Quadruplex': ['multi'],
};
const { data: comps } = await sb.from('market_indexes').select('*').is('prop_type', null).is('area_slug', null).is('parent_ticker', null);
const comp = comps.find(c => String(c.city).toLowerCase() === cityKey.toLowerCase());
if (!comp) { console.error('No composite ticker for ' + cityKey); process.exit(1); }
const { data: kids } = await sb.from('market_indexes').select('*').eq('parent_ticker', comp.ticker);
const tickers = [comp, ...(kids || [])];

const rows = (await all((a, b) => sb.from('cma_sales')
  .select('date_listed, date_pending, date_sold, days_on_market, price_original, price_list, fin_sqft_total, property_sub_type, sub_area')
  .ilike('sub_area', `${prefix} %`).not('date_listed', 'is', null).gt('price_list', 10000).range(a, b)))
  .filter(r => FAMILY[r.property_sub_type])
  .map(r => { const on = t(r.date_listed), off = t(r.date_pending || r.date_sold); return { ...r, on, off, mid: on + (off - on) / 2, orig: Number(r.price_original) || Number(r.price_list), last: Number(r.price_list), sqft: Number(r.fin_sqft_total) || null }; })
  .filter(r => r.off >= r.on && r.off - r.on <= 730 * DAY); // cma-asking-fe-v3: drop stale list dates
if (EXTRA) { // cma-asking-fe-v1
  const { data: polys } = await sb.from('area_boundaries').select('area_slug, area_name, polygon_geojson').eq('city', cityKey.toLowerCase());
  const ringsOf = (g) => { if (typeof g === 'string') g = JSON.parse(g); if (!g) return []; if (g.type === 'Feature') g = g.geometry; if (g.type === 'FeatureCollection') return g.features.flatMap(ringsOf); if (g.type === 'Polygon') return [g.coordinates[0]]; if (g.type === 'MultiPolygon') return g.coordinates.map(p => p[0]); return []; };
  const inside = ([x, y], ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const seen = new Set(), areas = []; for (const p of polys || []) { if (seen.has(p.area_slug)) continue; seen.add(p.area_slug); const rs = ringsOf(p.polygon_geojson); if (rs.length) areas.push({ name: p.area_name, rs }); }
  const now = Date.now(); let n = 0;
  for (const e of parse(fs.readFileSync(EXTRA, 'utf8').replace(/^\uFEFF/, ''), { columns: true, skip_empty_lines: true })) {
    if (!FAMILY[e.property_sub_type] || !e.date_listed || !(Number(e.price_list) > 10000)) continue;
    let sub = e.sub_area; const pt = [Number(e.lng), Number(e.lat)];
    if (pt[0] && pt[1]) { const hit = areas.find(a => a.rs.some(r => inside(pt, r))); if (hit) sub = `${prefix} ${hit.name}`; else if (sub === `${prefix} Ski Hill Area`) sub = `${prefix} Fernie Alpine Resort`; }
    const on = t(e.date_listed), off = e.date_off ? t(e.date_off) : now; if (!(off >= on)) continue;
    rows.push({ property_sub_type: e.property_sub_type, sub_area: sub, on, off, mid: on + (off - on) / 2, orig: Number(e.price_original) || Number(e.price_list), last: Number(e.price_list), sqft: Number(e.fin_sqft_total) || null }); n++;
  }
  console.log(`--extra: added ${n} unsold listings from ${EXTRA}`);
}

const pick = tk => rows.filter(r => (!tk.prop_type || FAMILY[r.property_sub_type].includes(String(tk.prop_type).toLowerCase()))
  && (!tk.area_slug || (() => { const a = slug(String(r.sub_area).slice(prefix.length + 1)), w = slug(tk.area_slug); return prefix === 'Fe' ? a === w : (a === w || a.includes(w) || w.includes(a)); /* cma-asking-fe-v1 */ })()));
const sets = new Map(tickers.map(tk => [tk.ticker, pick(tk)]));

const stored = await all((a, b) => sb.from('market_ticks').select('ticker, day, ask_index, actives, backfilled').in('ticker', tickers.map(x => x.ticker)).range(a, b));
const st = new Map(stored.map(r => [`${r.ticker}|${r.day}`, r]));
const feedStart = stored.filter(r => r.ticker === comp.ticker && !r.backfilled).map(r => r.day).sort()[0] || iso(Date.now());

function tick(tk, d) {
  const ms = t(d), act = sets.get(tk.ticker).filter(r => r.on <= ms && r.off > ms);
  const price = r => (ms < r.mid ? r.orig : r.last);
  const ask = tk.ref_sqft == null ? median(act.map(price))
    : ((m) => m == null ? null : m * Number(tk.ref_sqft))(median(act.filter(r => r.sqft >= 300 && r.sqft <= 10000).map(r => price(r) / r.sqft)));
  const all7 = sets.get(tk.ticker);
  return { ticker: tk.ticker, day: d, ask_index: ask == null ? null : Math.round(ask), actives: act.length,
    new_listings: all7.filter(r => r.on > ms - 7 * DAY && r.on <= ms).length, price_cuts: null,
    median_dom: act.length ? Math.round(median(act.map(r => (ms - r.on) / DAY))) : null,
    off_market_7d: all7.filter(r => r.off > ms - 7 * DAY && r.off <= ms).length, backfilled: true };
}
const days = []; for (let ms = t(FROM); ms < Date.now(); ms += 7 * DAY) days.push(iso(ms));
const out = [];
for (const d of days) {
  const kidTicks = (kids || []).map(k => tick(k, d));
  let c = tick(comp, d);
  const w = (kids || []).filter(k => k.prop_type && !k.area_slug && k.weight != null).map(k => [k, kidTicks.find(x => x.ticker === k.ticker)]).filter(([, x]) => x.ask_index != null && x.actives >= 5);
  if (w.length) c.ask_index = Math.round(w.reduce((s, [k, x]) => s + x.ask_index * k.weight, 0) / w.reduce((s, [k]) => s + Number(k.weight), 0));
  out.push(c, ...kidTicks);
}
if (SMOOTH > 1) { // cma-asking-fe-v2
  const h = Math.floor(SMOOTH / 2);
  for (const tk of tickers) {
    const ser = out.filter(r => r.ticker === tk.ticker), raw = ser.map(r => r.ask_index);
    ser.forEach((r, i) => { const w = raw.slice(Math.max(0, i - h), i + h + 1).filter(v => v != null); if (r.ask_index != null && w.length) r.ask_index = Math.round(median(w)); });
  }
  console.log(`Smoothed with a ${SMOOTH}-week centred median.`);
}
// Compare with what's already stored: old backfilled ticks (how Nanaimo was done) and the feed era (true full-market asking)
const cmp = out.filter(r => r.ticker === comp.ticker && st.has(`${r.ticker}|${r.day}`) && st.get(`${r.ticker}|${r.day}`).ask_index);
const row = r => { const s = st.get(`${r.ticker}|${r.day}`); return { day: r.day, era: s.backfilled ? 'old backfill' : 'feed', stored_ask: Math.round(s.ask_index), rebuilt_ask: r.ask_index, ratio: r.ask_index ? +(r.ask_index / s.ask_index).toFixed(3) : null, stored_actives: s.actives, rebuilt_actives: r.actives }; };
const sample = cmp.filter((r, i) => i % Math.max(1, Math.floor(cmp.length / 14)) === 0 || i === cmp.length - 1).map(row);
console.log(`${comp.ticker}: ${rows.length} ${prefix} listings, feed ticks start ${feedStart}. Rebuilt vs stored:`); console.table(sample);
for (const era of ['old backfill', 'feed']) { const rs = cmp.map(row).filter(x => x.era === era && x.ratio); if (rs.length) console.log(`${era}: ${rs.length} weeks, median rebuilt/stored = ${median(rs.map(x => x.ratio)).toFixed(3)}, actives ${median(rs.map(x => x.rebuilt_actives / x.stored_actives)).toFixed(2)}x`); }
// cma-asking-v2: only fill weeks before each ticker's existing history starts (the 2024+ backfill is full-market board data)
const firstOf = new Map(); for (const r of stored) if (!firstOf.has(r.ticker) || r.day < firstOf.get(r.ticker)) firstOf.set(r.ticker, r.day);
const compFirst = firstOf.get(comp.ticker) || iso(Date.now());
let writes = out.filter(r => r.day < compFirst && r.day < (firstOf.get(r.ticker) || compFirst) && !st.has(`${r.ticker}|${r.day}`));
if (REPLACE_BEFORE) {
  // cma-asking-v3: sold-only listings read lower than the full market, so scale each ticker by the median stored/rebuilt
  // ratio over the year after the join (where stored history is full board data), then overwrite only estimated rows.
  const joinEnd = iso(t(REPLACE_BEFORE) + 365 * DAY);
  const ratio = new Map();
  for (const tk of tickers) {
    const rs = out.filter(r => r.ticker === tk.ticker && r.day >= REPLACE_BEFORE && r.day < joinEnd && r.ask_index)
      .map(r => { const s = st.get(`${r.ticker}|${r.day}`); return s?.ask_index ? Number(s.ask_index) / r.ask_index : null; }).filter(Number.isFinite);
    ratio.set(tk.ticker, rs.length >= 8 ? median(rs) : RATIO_DEFAULT);
  }
  console.log('\nSplice ratio (full market / sold-only) by ticker:'); console.table(tickers.map(tk => ({ ticker: tk.ticker, ratio: ratio.get(tk.ticker) == null ? 'skip (no overlap)' : +ratio.get(tk.ticker).toFixed(3) + (RATIO_DEFAULT != null && ratio.get(tk.ticker) === RATIO_DEFAULT ? ' (default)' : '') })));
  writes = out.filter(r => r.day < REPLACE_BEFORE && ratio.get(r.ticker) != null && (!st.has(`${r.ticker}|${r.day}`) || st.get(`${r.ticker}|${r.day}`).backfilled))
    .map(r => ({ ...r, ask_index: r.ask_index == null ? null : Math.round(r.ask_index * ratio.get(r.ticker)) }));
  const show = writes.filter(r => r.ticker === comp.ticker && r.day.endsWith('-01') === false).filter((r, i, a) => i % Math.max(1, Math.floor(a.length / 12)) === 0 || i === a.length - 1);
  console.log(`\n${comp.ticker} rebuilt weeks (sample):`); console.table(show.map(r => ({ day: r.day, ask: r.ask_index, actives: r.actives })));
}
console.log(`\n${writes.length} weekly rows to write (${writes.map(r => r.day).sort()[0] || '-'} to ${writes.map(r => r.day).sort().at(-1) || '-'}${REPLACE_BEFORE ? `, replacing estimated weeks before ${REPLACE_BEFORE}` : `, before existing history from ${compFirst}`}).`);
if (dryRun) { console.log('Dry run, nothing written.'); process.exit(0); }
for (let i = 0; i < writes.length; i += 500) { const { error } = await sb.from('market_ticks').upsert(writes.slice(i, i + 500), { onConflict: 'ticker,day' }); if (error) throw new Error(error.message); }
console.log('Done.');
