// reset-demo-content-v1: clear the copied content off the agent demo sites (*.bc.realestate) so each can start over
// with copy written from the agent's own answers (see claude/content-originality-plan.md, item 7).
//   node scripts/reset-demo-content.mjs                 -> list what would change, per demo site (no writes)
//   node scripts/reset-demo-content.mjs --only tammygalvin.bc.realestate   -> just one site
//   node scripts/reset-demo-content.mjs --skip tammygalvin.bc.realestate,gerry.bc.realestate   -> leave some sites alone
//   node scripts/reset-demo-content.mjs --write         -> do it
// What --write does (all reversible, nothing is deleted):
//   - guides on the demo site -> status "draft" (hidden; add --delete-guides to delete them instead)
//   - area / search pages (anything that is not one of the five home types) -> unpublished, removed from popular searches
//   - the five home-type pages (homes, condos, townhomes, mobile-homes, land) stay live, but their copied intro and guide copy is cleared,
//     so they show the listings and the data line until the agent writes their own
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import { createHash } from 'node:crypto';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const purgeToken = createHash('sha256').update('cache-purge:' + env.SUPABASE_SERVICE_ROLE_KEY).digest('hex');
const args = process.argv.slice(2), has = (f) => args.includes(f);
const only = has('--only') ? String(args[args.indexOf('--only') + 1] || '').toLowerCase() : '';
const skip = has('--skip') ? String(args[args.indexOf('--skip') + 1] || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean) : [];
const WRITE = has('--write'), DELETE_GUIDES = has('--delete-guides');
// home-type pages = the five plain types, with or without a city prefix (homes, condos, parksville-condos, ...)
const TYPE_SLUGS = ['homes', 'condos', 'townhomes', 'mobile-homes', 'land'];
const TYPE_ONLY = (p, city) => { const slug = String(p.slug || '').toLowerCase(), c = String(city || '').toLowerCase().replace(/\s+/g, '-'); return TYPE_SLUGS.includes(slug) || TYPE_SLUGS.some((t) => slug === `${c}-${t}`); };

const { data: sites, error } = await sb.from('sites').select('id, domain, site_name, city').ilike('domain', '%.bc.realestate').order('domain');
if (error) { console.error(error.message); process.exit(1); }
const targets = (sites || []).filter((s) => (!only || s.domain === only) && !skip.includes(s.domain));
console.log(`${targets.length} demo site(s)${WRITE ? ' - WRITING' : ' - dry run, nothing changes'}\n`);
for (const s of targets) {
  const { data: guides } = await sb.from('guide_pages').select('id, slug, status').eq('site_id', s.id);
  const { data: pages } = await sb.from('intent_pages').select('*').eq('site_id', s.id);
  const typePages = (pages || []).filter((p) => TYPE_ONLY(p, s.city)), otherPages = (pages || []).filter((p) => !TYPE_ONLY(p, s.city));
  const liveGuides = (guides || []).filter((g) => g.status === 'live');
  console.log(`${s.domain}  (${s.site_name || ''} · ${s.city || ''})`);
  console.log(`  guides: ${(guides || []).length} (${liveGuides.length} live) -> ${DELETE_GUIDES ? 'delete' : 'draft'}`);
  console.log(`  area/search pages to unpublish: ${otherPages.filter((p) => p.is_published).length}  ${otherPages.filter((p) => p.is_published).map((p) => p.slug).slice(0, 8).join(', ')}${otherPages.length > 8 ? ', ...' : ''}`);
  console.log(`  home-type pages kept, copy cleared: ${typePages.length}  ${typePages.map((p) => p.slug).join(', ')}`);
  if (!WRITE) continue;
  if ((guides || []).length) {
    const q = DELETE_GUIDES ? sb.from('guide_pages').delete().eq('site_id', s.id) : sb.from('guide_pages').update({ status: 'draft' }).eq('site_id', s.id);
    const { error: e } = await q; if (e) console.error('  guides FAILED:', e.message);
  }
  for (const p of otherPages) { const { error: e } = await sb.from('intent_pages').update({ is_published: false, featured_rank: null }).eq('id', p.id); if (e) console.error('  unpublish FAILED', p.slug, e.message); }
  for (const p of typePages) { const { error: e } = await sb.from('intent_pages').update({ intro_copy: null, neighbourhood_copy: null, buyer_guide_copy: null, seo_intro: null, seo_body: null, seo_long: null, market_commentary: null }).eq('id', p.id); if (e) console.error('  clear FAILED', p.slug, e.message); }
  // clear this demo site's cached pages on production (needs the cache-purge-v1 endpoint, deployed)
  const tag = 'host-' + String(s.domain).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const pr = await fetch('https://bc.realestate/api/purge-cache', { method: 'POST', headers: { 'content-type': 'application/json', 'x-purge-token': purgeToken }, body: JSON.stringify({ tags: [tag] }) }).catch(() => null);
  console.log(pr && pr.ok ? '  done, cache cleared' : '  done (cache not cleared; it refreshes within a few hours)');
}
if (!WRITE) console.log('\nRun with --write to apply. Then clear the cache: re-save each site in its Settings, or wait a few hours.');
