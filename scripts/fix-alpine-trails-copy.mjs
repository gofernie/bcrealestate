// fix-alpine-trails-copy-v1: Alpine Trails copy said it was close to Fernie Alpine Resort. It is by the trails at the top end of town, further from the resort.
//   node scripts/fix-alpine-trails-copy.mjs          -> show every copy field for the page (no writes)
//   node scripts/fix-alpine-trails-copy.mjs --write  -> replace the hero intro
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const NEW_INTRO = "Alpine Trails sits at the top end of town, right beside some of Fernie's best trail networks. It suits buyers who want to hike or ride straight from their doorstep, in a quieter spot away from the resort side of town.";
const { data: rows, error } = await sb.from('area_boundaries').select('*').eq('city', 'fernie').ilike('area_slug', '%alpine-trails%');
if (error) { console.error(error.message); process.exit(1); }
if (!rows.length) { console.error('No Alpine Trails row found for fernie'); process.exit(1); }
for (const r of rows) {
  console.log(`\n=== area_boundaries ${r.area_slug} (id ${r.id})`);
  for (const [k, v] of Object.entries(r)) if (typeof v === 'string' && v.length > 20 && k !== 'polygon_geojson') console.log(`\n[${k}]${/resort/i.test(v) ? '  <-- mentions resort' : ''}\n${v}`);
  const { data: ov } = await sb.from('site_area_pages').select('*').eq('area_boundary_id', r.id);
  for (const o of ov || []) {
    console.log(`\n--- site_area_pages override (site ${o.site_id}, id ${o.id})`);
    for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.length > 20) console.log(`\n[${k}]${/resort/i.test(v) ? '  <-- mentions resort' : ''}\n${v}`);
  }
  if (process.argv.includes('--write')) {
    const { error: e1 } = await sb.from('area_boundaries').update({ intro_copy: NEW_INTRO }).eq('id', r.id);
    console.log(e1 ? `\nFAILED area_boundaries: ${e1.message}` : `\nSaved new intro to area_boundaries ${r.id}`);
    for (const o of ov || []) if (o.intro_copy) { const { error: e2 } = await sb.from('site_area_pages').update({ intro_copy: NEW_INTRO }).eq('id', o.id); console.log(e2 ? `FAILED override ${o.id}: ${e2.message}` : `Saved new intro to override ${o.id}`); }
  }
}
