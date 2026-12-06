// cma-fe-v3: copy the Xposure extras onto the Fernie rows in cma_sales: lat/lng (map + distance), first photo,
// photo key (the viewer finds the rest), and the listing description (public remarks).
// Needs the columns first (see the SQL in the chat). Safe to re-run; re-run after every Fernie import.
// Usage: node --env-file=.env scripts/set-fe-extras.mjs
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const read = (f) => parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''), { columns: true, skip_empty_lines: true, relax_quotes: true });

const byMls = new Map();
for (const r of read('data/cma-fernie/fernie_coords.csv')) {
  const lat = Number(r.lat), lng = Number(r.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) byMls.set(String(r.mls), { lat, lng });
}
for (const r of read('data/cma-fernie/fernie_photos_remarks.csv')) {
  const key = String(r.photo_key || '').trim();
  const row = byMls.get(String(r.mls)) || {};
  if (/^[0-9A-F]{8}$/.test(key)) {
    row.photo_key = key;
    row.image_url = `https://images.realtyserver.com/photo_server.php?btnSubmit=GetPhoto&board=air&name=${key}.L01&hi_res=true`;
  }
  if (String(r.remarks || '').trim()) row.public_remarks = String(r.remarks).trim();
  byMls.set(String(r.mls), row);
}

const rows = [...byMls.entries()];
let done = 0, failed = 0;
for (let i = 0; i < rows.length; i += 20) {
  await Promise.all(rows.slice(i, i + 20).map(async ([mls, patch]) => {
    const { error } = await sb.from('cma_sales').update(patch).eq('mls_no', mls);
    if (error) { failed++; if (failed < 4) console.log(`${mls}: ${error.message}`); } else done++;
  }));
  process.stdout.write(`\r${done + failed} / ${rows.length}`);
}
console.log(`\nDone. ${done} updated, ${failed} failed (MLS numbers not in cma_sales, e.g. sales left out of the import, just do nothing).`);
