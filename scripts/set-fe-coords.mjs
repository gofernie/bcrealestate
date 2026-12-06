// cma-fe-v2: copy the Xposure lat/lng onto the Fernie rows in cma_sales, so the CMA can map comps by distance.
// Needs the lat/lng columns first (see the SQL in the chat). Safe to re-run.
// Usage: node --env-file=.env scripts/set-fe-coords.mjs
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const rows = parse(fs.readFileSync('data/cma-fernie/fernie_coords.csv', 'utf8'), { columns: true, skip_empty_lines: true })
  .map((r) => ({ mls: String(r.mls), lat: Number(r.lat), lng: Number(r.lng) }))
  .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && r.lat && r.lng);

let done = 0, failed = 0;
for (let i = 0; i < rows.length; i += 20) {
  await Promise.all(rows.slice(i, i + 20).map(async (r) => {
    const { error } = await sb.from('cma_sales').update({ lat: r.lat, lng: r.lng }).eq('mls_no', r.mls);
    if (error) { failed++; if (failed < 4) console.log(`${r.mls}: ${error.message}`); } else done++;
  }));
  process.stdout.write(`\r${done + failed} / ${rows.length}`);
}
console.log(`\nDone. ${done} updated, ${failed} failed.`);
