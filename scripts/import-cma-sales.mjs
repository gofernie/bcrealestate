// Import VIREB Matrix "cma sold" CSV exports into Supabase (public.cma_sales).
// Usage:
//   node --env-file=.env scripts/import-cma-sales.mjs data/cma/*.csv            (upload)
//   node --env-file=.env scripts/import-cma-sales.mjs data/cma/*.csv --dry-run  (check only)
// Accepts raw Matrix exports or the merged file. Upserts on MLS number, so re-running is safe.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
let files = args.filter(a => !a.startsWith('--'));
// PowerShell doesn't expand globs, so do it here
files = files.flatMap(f => {
  if (!f.includes('*')) return [f];
  const dir = path.dirname(f);
  const re = new RegExp('^' + path.basename(f).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
  return fs.readdirSync(dir).filter(n => re.test(n)).map(n => path.join(dir, n));
});
if (!files.length) { console.error('No CSV files given.'); process.exit(1); }

const T = 'text', N = 'num', I = 'int', D = 'date', B = 'bool';
const MAP = {
  'MLS® No': ['mls_no', T], 'Status': ['status', T], 'Address': ['address', T],
  'Unit Number': ['unit_number', T], 'Street Number': ['street_number', T], 'Street': ['street', T],
  'Street Suffix': ['street_suffix', T], 'City': ['city', T], 'Sub Area': ['sub_area', T],
  'Subdivision Name': ['subdivision_name', T], 'Postal Code': ['postal_code', T], 'Complex Name': ['complex_name', T],
  'Price Original': ['price_original', N], 'Price List': ['price_list', N], 'Price Sold': ['price_sold', N],
  'Date Listed': ['date_listed', D], 'Date Pending': ['date_pending', D], 'Date Sold': ['date_sold', D],
  'Days On Market': ['days_on_market', I], 'Assessed Value': ['assessed_value', N], 'Assessed Year': ['assessed_year', I],
  'Beds': ['beds', I], 'Baths': ['baths', N], 'Fin SqFt Total': ['fin_sqft_total', I], 'SqFt Total': ['sqft_total', I],
  'SqFt Fin Main': ['sqft_fin_main', I], 'SqFt Fin Second': ['sqft_fin_second', I], 'SqFt Fin Lower': ['sqft_fin_lower', I],
  'SqFt Unfinished': ['sqft_unfinished', I], 'Lot Size SqFt': ['lot_size_sqft', N], 'Lot Size Acres': ['lot_size_acres', N],
  'Year Built (Est)': ['year_built', I], 'Property Type': ['property_type', T], 'Property Sub Type': ['property_sub_type', T],
  'Building Style': ['building_style', T], 'Levels In Unit': ['levels_in_unit', T], 'Basement?': ['has_basement', B],
  'Basement Description': ['basement_description', T], 'Additional Accommodation': ['additional_accommodation', T],
  'Garage Spaces': ['garage_spaces', I], 'Carport Spaces': ['carport_spaces', I], 'Parking Total Spaces': ['parking_total', I],
  'View': ['view', T], 'Waterfront?': ['waterfront', B], 'Waterfront Features': ['waterfront_features', T],
  'Strata/Pad Fee': ['strata_fee', N], 'Zoning Code': ['zoning_code', T], 'Taxes': ['taxes', N],
  'Tax Year': ['tax_year', I], 'Public Remarks': ['public_remarks', T],
};

function conv(v, type) {
  if (v == null) return null;
  v = String(v).trim();
  if (v === '') return null;
  if (type === T) return v;
  if (type === B) return /^(true|yes|y|1)$/i.test(v) ? true : /^(false|no|n|0)$/i.test(v) ? false : null;
  if (type === D) {
    const m = v.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/) || null;
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const u = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // MM/DD/YYYY
    return u ? `${u[3]}-${u[1].padStart(2, '0')}-${u[2].padStart(2, '0')}` : null;
  }
  const n = Number(v.replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n)) return null;
  return type === I ? Math.round(n) : n;
}

const clean = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function addressKey(r) {
  // unit|number|street+suffix|postal FSA — links repeat sales of the same property
  return [clean(r.unit_number), clean(r.street_number), clean((r.street || '') + (r.street_suffix || '')),
          clean(r.postal_code).slice(0, 3)].join('|');
}

const byMls = new Map();
const unknownCols = new Set();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
  const recs = parse(text, { columns: true, skip_empty_lines: true, relax_column_count: true });
  for (const rec of recs) {
    const row = {};
    for (const [h, v] of Object.entries(rec)) {
      const m = MAP[h.trim()];
      if (!m) { if (h !== 'Address Key') unknownCols.add(h); continue; }
      row[m[0]] = conv(v, m[1]);
    }
    if (!row.mls_no) continue;
    for (const k of ['lot_size_sqft', 'lot_size_acres']) if (row[k] === 0) row[k] = null;
    row.address_key = addressKey(row);
    byMls.set(row.mls_no, row); // later files win on duplicate MLS numbers
  }
  console.log(`${path.basename(f)}: ${recs.length} rows`);
}
const rows = [...byMls.values()];
const dates = rows.map(r => r.date_sold).filter(Boolean).sort();
console.log(`\n${rows.length} unique sales, sold ${dates[0]} to ${dates.at(-1)}`);
if (unknownCols.size) console.log('Ignored columns:', [...unknownCols].join(', '));
console.log('No price_sold:', rows.filter(r => r.price_sold == null).length,
            '| No date_sold:', rows.filter(r => !r.date_sold).length,
            '| No sqft:', rows.filter(r => !r.fin_sqft_total).length);
if (dryRun) { console.log('\nDry run, nothing uploaded. Sample row:\n', rows[0]); process.exit(0); }

const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) { console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in env.'); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });

const BATCH = 500;
for (let i = 0; i < rows.length; i += BATCH) {
  const chunk = rows.slice(i, i + BATCH);
  let error;
  for (let t = 1; t <= 4; t++) {
    try { ({ error } = await sb.from('cma_sales').upsert(chunk, { onConflict: 'mls_no' })); } catch (e) { error = e; }
    if (!error) break;
    console.log(`\nBatch at ${i} attempt ${t} failed: ${error.message} - retrying`);
    await new Promise(r => setTimeout(r, 3000 * t));
  }
  if (error) { console.error(`Batch at ${i} failed:`, error.message); process.exit(1); }
  process.stdout.write(`\rUploaded ${Math.min(i + BATCH, rows.length)} / ${rows.length}`);
}
console.log('\nDone.');
