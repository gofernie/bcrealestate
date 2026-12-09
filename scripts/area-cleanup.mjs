// area-cleanup-v1: remove area pages that shouldn't exist (dropped Calgary, Nelson duplicate).
//   node scripts/area-cleanup.mjs           -> report what each one is tied to (no changes)
//   node scripts/area-cleanup.mjs --delete  -> back up the rows to _area-cleanup-backup.json, then delete them
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const TARGETS = [['calgary', 'mahogany'], ['calgary', 'auburn-bay'], ['nelson', 'west-arm-south-slocan']];
const lc = (s) => String(s || '').toLowerCase().replace(/-/g, ' ').trim();
const found = [];
for (const [city, slug] of TARGETS) {
  const { data: rows } = await sb.from('area_boundaries').select('*').eq('city', city).eq('area_slug', slug);
  if (!rows?.length) { console.log(`${city}/${slug}: not found (already gone)`); continue; }
  for (const r of rows) {
    const name = r.area_name || slug;
    const sap = await sb.from('site_area_pages').select('id,site_id', { count: 'exact' }).eq('area_boundary_id', r.id);
    const lst = await sb.from('listing_rows').select('id', { count: 'exact', head: true }).eq('status', 'A').ilike('normalized_area', name);
    console.log(`${city}/${slug}  (id ${r.id})`);
    console.log(`   site override rows: ${sap.count ?? 0}   active listings tagged "${name}": ${lst.count ?? 0}`);
    found.push({ area: r, siteAreaPages: sap.data || [] });
  }
}
if (!args()) { console.log('\nNothing changed. Run with --delete to back up and remove these.'); process.exit(0); }
function args() { return process.argv.includes('--delete'); }
fs.writeFileSync('_area-cleanup-backup.json', JSON.stringify(found, null, 2));
console.log(`\nbacked up ${found.length} area(s) to _area-cleanup-backup.json`);
for (const f of found) {
  if (f.siteAreaPages.length) { const { error } = await sb.from('site_area_pages').delete().eq('area_boundary_id', f.area.id); if (error) { console.error('site_area_pages failed', f.area.area_slug, error.message); continue; } }
  const { error } = await sb.from('area_boundaries').delete().eq('id', f.area.id);
  console.log(error ? `FAILED ${f.area.city}/${f.area.area_slug}: ${error.message}` : `deleted ${f.area.city}/${f.area.area_slug}`);
}
