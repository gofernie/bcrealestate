// cma-ticker-v1: fill a city's market ticker history (5Y/10Y) from the Matrix exports in cma_sales.
// Usage:
//   node --env-file=.env scripts/backfill-cma-ticker-history.mjs parksville PQ --dry-run   (check only)
//   node --env-file=.env scripts/backfill-cma-ticker-history.mjs parksville PQ             (write)
// <city> = market_indexes city of the composite ticker; <prefix> = cma_sales Sub Area prefix (PQ, Na).
// cma-ticker-v2: writes market_months rows with method 'matrix' (median sale price, 3-mo rolling). Matrix is fuller than
// the Repliers sold feed, so it wins for every month up to the last full month of the export; the feed covers later months.
// build_market_months skips 'matrix' rows (migration 20261203010000). Re-running is safe; re-export monthly to keep it current.
//   --feed-wins     old behaviour: only fill months before the feed starts
//   --why=YYYY-MM   list that month's Matrix sales the feed is missing, and why
// cma-ticker-v3: Matrix "Date Sold" is the completion date (~45 days after firm); the feed dates a sale when it goes firm.
// So sales are dated by Date Pending (firm), and Matrix only wins up to 3 months before the export, since later firm
// sales may not have completed yet (still Pending, so not in a sold export).
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run'), feedWins = args.includes('--feed-wins'), noAreas = args.includes('--no-areas'); // cma-fe-areas-v1
const AREA_ALIAS = {}; // cma-fe-areas-v2: Fernie sub areas now come from the area polygons (assign-fe-areas.mjs), so Fe areas match their slug exactly
const why = (args.find(a => a.startsWith('--why=')) || '').slice(6);
const [cityKey, prefix] = args.filter(a => !a.startsWith('--'));
if (!cityKey || !prefix) { console.error('Usage: ... <city> <subAreaPrefix> [--dry-run]'); process.exit(1); }
const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
const sb = createClient(url, key, { auth: { persistSession: false } });

async function all(build) {
  const out = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await build(a, a + 999);
    if (error) throw new Error(error.message);
    out.push(...data); if (data.length < 1000) return out;
  }
}
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return null; const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const ym = d => String(d).slice(0, 7);
const addM = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const slug = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Matrix sub type -> normalized_type names the tickers may use
const FAMILY = {
  'Single Family Detached': ['house', 'single-family', 'detached'], 'Condo Apartment': ['condo', 'apartment'],
  'Row/Townhouse': ['townhouse', 'townhome'], 'Manufactured Home': ['mobile', 'manufactured', 'mobile-home'],
  'Land': ['land', 'lot', 'lots'], 'Half Duplex': ['duplex', 'half-duplex', 'multi'], 'Full Duplex': ['duplex', 'multi'],
  'Triplex': ['multi'], 'Quadruplex': ['multi'],
};

// 1. tickers
const { data: comps, error: ce } = await sb.from('market_indexes').select('*').is('prop_type', null).is('area_slug', null).is('parent_ticker', null);
if (ce) throw new Error(ce.message);
const comp = comps.find(c => String(c.city).toLowerCase().replace(/-/g, ' ') === cityKey.toLowerCase().replace(/-/g, ' '));
if (!comp) { console.error(`No composite ticker for "${cityKey}". Cities with tickers: ${comps.map(c => c.city).join(', ')}`); process.exit(1); }
const { data: kids } = await sb.from('market_indexes').select('*').eq('parent_ticker', comp.ticker);
const tickers = [comp, ...(kids || [])];

// 2. sales
const sales = (await all((a, b) => sb.from('cma_sales')
  .select('date_sold, date_pending, price_sold, price_list, days_on_market, property_sub_type, sub_area, fin_sqft_total')
  .ilike('sub_area', `${prefix} %`).not('date_sold', 'is', null).gt('price_sold', 10000).range(a, b)))
  .filter(r => FAMILY[r.property_sub_type])
  .map(r => ({ ...r, completed: r.date_sold, date_sold: r.date_pending || r.date_sold })); // date by firm date
const areaSlugs = new Set(sales.map(r => slug(String(r.sub_area).slice(prefix.length + 1))));
console.log(`${comp.ticker} (${comp.city}): ${tickers.length} tickers, ${sales.length} ${prefix} sales ${sales.map(r => r.date_sold).sort()[0]} to ${sales.map(r => r.date_sold).sort().at(-1)}`);

// 3. existing rows
const existing = await all((a, b) => sb.from('market_months').select('ticker, month, method, sold_index, sold_count').in('ticker', tickers.map(t => t.ticker)).range(a, b));
const ex = new Map(existing.map(r => [`${r.ticker}|${ym(r.month)}`, r]));
const thisMonth = new Date().toISOString().slice(0, 7);
const first = ym(sales.map(r => r.date_sold).sort()[0]);
const matrixEnd = addM(ym(sales.map(r => r.completed).sort().at(-1)), -2); // Matrix wins through 3 months before the export

const writes = [], report = [], built = new Map(); // cma-ticker-v4: every computed row, for the composite blend
for (const t of tickers) {
  let rows = sales;
  if (t.prop_type) rows = rows.filter(r => FAMILY[r.property_sub_type].includes(String(t.prop_type).toLowerCase()));
  if (t.area_slug) { const want = slug(t.area_slug), alias = AREA_ALIAS[prefix + '|' + want] || (prefix === 'Fe' ? want : undefined); if (noAreas && !alias) { report.push({ ticker: t.ticker, type: '', area: t.area_slug, sales: 0, note: 'area skipped (--no-areas)' }); continue; } rows = rows.filter(r => { const a = slug(String(r.sub_area).slice(prefix.length + 1)); return alias ? a === alias : (a === want || a.includes(want) || want.includes(a)); }); } // cma-fe-areas-v1
  const feedStart = feedWins ? (existing.filter(r => r.ticker === t.ticker && !['median', 'matrix'].includes(r.method)).map(r => ym(r.month)).sort()[0] || thisMonth) : matrixEnd;
  if (!rows.length) { report.push({ ticker: t.ticker, type: t.prop_type || '', area: t.area_slug || '', sales: 0, note: 'NO MATCHING SALES - skipped' }); continue; }
  const byMonth = new Map();
  for (const r of rows) { const m = ym(r.date_sold); (byMonth.get(m) || byMonth.set(m, []).get(m)).push(r); }
  let n = 0, overlap = [];
  for (let m = first; m < thisMonth; m = addM(m, 1)) {
    const win = [addM(m, -2), addM(m, -1), m].flatMap(k => byMonth.get(k) || []);
    if (!win.length) continue;
    const row = {
      ticker: t.ticker, month: `${m}-01`, method: 'matrix',
      // cma-ticker-v4: same formula as build_market_months: $/sq ft x ref_sqft when the ticker has one, else median price
      sold_index: Math.round(t.ref_sqft
        ? median(win.filter(r => Number(r.fin_sqft_total) >= 300 && Number(r.fin_sqft_total) <= 10000).map(r => Number(r.price_sold) / Number(r.fin_sqft_total))) * Number(t.ref_sqft)
        : median(win.map(r => Number(r.price_sold)))),
      sold_count: (byMonth.get(m) || []).length,
      sale_to_list: median(win.filter(r => r.price_list > 0).map(r => r.price_sold / r.price_list)),
      sold_dom: ((d) => d == null ? null : Math.round(d))(median(win.filter(r => r.days_on_market != null).map(r => Number(r.days_on_market)))),
      thin: win.length < (t.min_sales ?? 5),
    };
    built.set(`${t.ticker}|${m}`, row);
    const e = ex.get(`${t.ticker}|${m}`);
    if (e && !['median', 'matrix'].includes(e.method)) overlap.push([m, e.sold_count, row.sold_count]);
    if (m >= feedStart || (feedWins && e && !['median', 'matrix'].includes(e.method))) continue;
    writes.push(row); n++;
  }
  report.push({ ticker: t.ticker, type: t.prop_type || '', area: t.area_slug || '', sales: rows.length, matrix_to: addM(feedStart, -1), months_written: n,
    'overlap feed/cma count (last 3 mo)': overlap.slice(-3).map(o => `${o[0]} ${o[1]}/${o[2]}`).join('  ') });
}
// cma-ticker-v4: composites are a weighted blend of their type tickers (not thin), same as build_market_months
const typeKids = (kids || []).filter(k => k.prop_type && !k.area_slug);
if (typeKids.length) for (const w of writes) {
  if (w.ticker !== comp.ticker) continue;
  let sum = 0, wt = 0;
  for (const k of typeKids) { const r = built.get(`${k.ticker}|${ym(w.month)}`); if (r && r.sold_index && !r.thin) { sum += r.sold_index * Number(k.weight || 0); wt += Number(k.weight || 0); } }
  if (wt > 0) w.sold_index = Math.round(sum / wt);
}
console.table(report);
// cma-ticker-v4: check the seam: last Matrix months vs the feed months after them
for (const tk of [comp, ...typeKids]) {
  const mx = writes.filter(w => w.ticker === tk.ticker).sort((x, y) => x.month < y.month ? -1 : 1).slice(-3).map(w => `${ym(w.month)} ${w.sold_index}`);
  const fd = existing.filter(r => r.ticker === tk.ticker && !['median', 'matrix'].includes(r.method) && ym(r.month) > (mx.length ? mx.at(-1).slice(0, 7) : '')).sort((x, y) => x.month < y.month ? -1 : 1).slice(0, 3).map(r => `${ym(r.month)} ${Math.round(r.sold_index)}`);
  console.log(`seam ${tk.ticker}: matrix ${mx.join(', ')}  |  feed ${fd.join(', ')}`);
}
const missingAreas = (kids || []).filter(k => k.area_slug).filter(k => !report.find(r => r.ticker === k.ticker && r.sales));
if (missingAreas.length) console.log(`Area slugs in ${prefix} sales: ${[...areaSlugs].sort().join(', ')}`);
console.log(`\n${writes.length} rows to write (method 'matrix'), Matrix wins through ${addM(writes.map(w => ym(w.month)).sort().at(-1) || first, 0)}.`);
if (why) {
  const ms = (await all((a, b) => sb.from('cma_sales').select('mls_no, city, sub_area, property_sub_type, date_sold, date_pending')
    .ilike('sub_area', `${prefix} %`).gte('date_pending', `${why}-01`).lt('date_pending', `${addM(why, 1)}-01`).range(a, b)));
  const { data: fl } = await sb.from('sold_listings').select('mls_number, city, market_city, normalized_type, normalized_area, sold_date, sold_price').in('mls_number', ms.map(r => r.mls_no));
  const f = new Map((fl || []).map(r => [String(r.mls_number), r]));
  const tally = {}; const bump = k => { tally[k] = (tally[k] || 0) + 1; };
  const odd = [];
  for (const r of ms) {
    const x = f.get(String(r.mls_no));
    if (!x) { bump(`not in feed at all (${r.property_sub_type})`); continue; }
    const c = String(x.market_city || x.city || '').toLowerCase();
    if (c !== String(comp.city).toLowerCase()) { bump(`in feed, city "${c}"`); continue; }
    if (['', 'sale', 'other', 'commercial', 'business'].includes(String(x.normalized_type || ''))) { bump(`in feed, type "${x.normalized_type}"`); continue; }
    if (ym(x.sold_date) !== why) { bump(`in feed, sold date ${x.sold_date}`); odd.push(`${r.mls_no} matrix firm ${r.date_pending} feed ${x.sold_date}`); continue; }
    bump('counted by both');
  }
  console.log(`\nWhy (${why}): ${ms.length} Matrix sales that went firm that month`); console.table(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([reason, n]) => ({ reason, n })));
  if (odd.length) console.log(odd.slice(0, 5).join('\n'));
}
if (dryRun) { console.log('Dry run, nothing written.'); process.exit(0); }
for (let i = 0; i < writes.length; i += 500) {
  const { error } = await sb.from('market_months').upsert(writes.slice(i, i + 500), { onConflict: 'ticker,month' });
  if (error) throw new Error(error.message);
}
console.log('Done.');
