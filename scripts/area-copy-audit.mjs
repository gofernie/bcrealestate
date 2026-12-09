// area-copy-audit-v1: what the "Area overview" box shows on every area page (read-only).
//   node scripts/area-copy-audit.mjs            -> per-city summary + the problem pages
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const clean = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const { data, error } = await sb.from('area_boundaries').select('id,city,area_slug,area_name,intro_copy,short_description,neighbourhood_copy,seo_long');
if (error) { console.error(error.message); process.exit(1); }
const rows = data.map((r) => {
  const first = clean(String(r.neighbourhood_copy || '').split(/\n\n|\r\n\r\n/).map((x) => x.trim()).filter(Boolean)[0]);
  const intro = clean(r.intro_copy || r.short_description);
  let shows, ok;
  if (first.length >= 120) { shows = 'guide paragraph'; ok = true; }
  else if (first) { shows = 'short paragraph (' + first.length + ' chars)'; ok = false; }
  else if (clean(r.intro_copy)) { shows = 'hero intro again (duplicate)'; ok = false; }
  else if (clean(r.seo_intro)) { shows = 'seo_intro'; ok = clean(r.seo_intro).length >= 120; }
  else { shows = 'stock line'; ok = false; }
  return { city: r.city, slug: r.area_slug, shows, ok, hasLong: clean(r.seo_long).length > 0 };
});
const by = {}; rows.forEach((r) => { const c = (by[r.city] ??= { total: 0, ok: 0, bad: 0 }); c.total++; r.ok ? c.ok++ : c.bad++; });
console.log('city'.padEnd(20), 'areas', '  ok', 'needs-copy');
Object.entries(by).sort((a, b) => b[1].bad - a[1].bad).forEach(([c, v]) => console.log(String(c).padEnd(20), String(v.total).padStart(5), String(v.ok).padStart(4), String(v.bad).padStart(10)));
const bad = rows.filter((r) => !r.ok);
console.log(`\n${rows.length} areas, ${rows.length - bad.length} ok, ${bad.length} need overview copy:`);
bad.forEach((r) => console.log(' ', r.city.padEnd(18), r.slug.padEnd(34), r.shows, r.hasLong ? '(has seo_long)' : ''));
