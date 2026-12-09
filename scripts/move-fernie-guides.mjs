// move-fernie-guides-v1: move the Fernie guides from the bc.realestate Fernie site to fernie.homes.
// Old bc.realestate guide URLs 301 to fernie.homes once the guides-moved-v1 code is deployed (deploy first).
//   node scripts/move-fernie-guides.mjs          -> list what would move (no writes)
//   node scripts/move-fernie-guides.mjs --write  -> move them and clear the Fernie cache on production
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const FROM = '33dcb2be-359a-40ce-9869-6e63f3168afe'; // Fernie Homes (bc.realestate)
const TO = 'e426fde3-e6cb-4c83-ae5e-595c2a55790d';   // Fernie Homes (fernie.homes)

const { data: moving, error } = await sb.from('guide_pages').select('id, slug, title, status').eq('site_id', FROM).eq('city', 'fernie');
if (error) { console.error(error.message); process.exit(1); }
const { data: there } = await sb.from('guide_pages').select('slug').eq('site_id', TO).eq('city', 'fernie');
const taken = new Set((there || []).map((r) => r.slug));
console.log(`${moving.length} guide(s) on bc.realestate/fernie:`);
for (const g of moving) console.log(`  ${g.status.padEnd(5)}  ${g.slug}  ${taken.has(g.slug) ? '  <-- fernie.homes already has this slug, will be skipped' : ''}\n         ${g.title}`);
if (!process.argv.includes('--write')) { console.log('\nRun with --write to move them.'); process.exit(0); }

let n = 0;
for (const g of moving) {
  if (taken.has(g.slug)) continue;
  const { error: e } = await sb.from('guide_pages').update({ site_id: TO, updated_at: new Date().toISOString() }).eq('id', g.id);
  if (e) console.error(`FAILED ${g.slug}: ${e.message}`); else { n++; console.log(`moved ${g.slug}`); }
}
console.log(`\nMoved ${n} of ${moving.length}.`);
const token = createHash('sha256').update('cache-purge:' + env.SUPABASE_SERVICE_ROLE_KEY).digest('hex');
const r = await fetch('https://bc.realestate/api/purge-cache', { method: 'POST', headers: { 'content-type': 'application/json', 'x-purge-token': token }, body: JSON.stringify({ tags: ['city-fernie', 'host-fernie-homes'] }) }).catch(() => null);
console.log(r && r.ok ? 'Cleared the Fernie cache on production.' : 'Could not clear the production cache (is the latest code deployed?). Pages update within a few hours anyway.');
