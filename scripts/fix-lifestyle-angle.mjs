// fix-lifestyle-angle-v1: the site setup page briefly saved card text into intent_pages.lifestyle_angle, which is really the
// page kind ("category" / "intent" / "polygon") used by admin lists and filters. This puts the kind back.
//   node scripts/fix-lifestyle-angle.mjs          -> list rows that need fixing (no writes)
//   node scripts/fix-lifestyle-angle.mjs --write  -> fix them
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const KINDS = ['category', 'intent', 'polygon'];
const { data, error } = await sb.from('intent_pages').select('id, slug, city, site_id, lifestyle_angle, polygon_geojson, area').not('lifestyle_angle', 'is', null).limit(10000);
if (error) { console.error(error.message); process.exit(1); }
// only card text (it has spaces); single-word tags like "family" or "walkable" are real lifestyle tags and stay
const bad = (data || []).filter((r) => !KINDS.includes(String(r.lifestyle_angle).toLowerCase()) && /\s/.test(String(r.lifestyle_angle).trim()));
console.log(`${bad.length} row(s) with card text in lifestyle_angle`);
for (const r of bad) {
  const kind = r.polygon_geojson || r.area ? 'polygon' : 'category';
  console.log(`  ${r.city}/${r.slug} -> ${kind}   (was: "${String(r.lifestyle_angle).slice(0, 60)}")`);
  if (process.argv.includes('--write')) { const { error: e } = await sb.from('intent_pages').update({ lifestyle_angle: kind }).eq('id', r.id); if (e) console.error('   FAILED', e.message); }
}
if (!process.argv.includes('--write')) console.log('\nRun with --write to fix.');
