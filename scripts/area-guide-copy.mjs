// area-guide-v1: full neighbourhood copy (intro + guide + extra paragraphs) for area pages that have NONE.
// Built from the area's own data: current listings in that area, neighbourhood census, and well-established location facts only.
//   node scripts/area-guide-copy.mjs                    -> count areas with no copy, per city (no AI, no writes)
//   node scripts/area-guide-copy.mjs --preview          -> draft into _area-guides-preview.md/.json (no writes)
//   node scripts/area-guide-copy.mjs --preview --city nelson
//   node scripts/area-guide-copy.mjs --retry            -> redo only failed drafts
//   node scripts/area-guide-copy.mjs --write            -> save reviewed drafts (only fills fields that are still empty)
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const args = process.argv.slice(2); const has = (f) => args.includes(f);
const cityArg = args.includes('--city') ? args[args.indexOf('--city') + 1] : '';
const SKIP_CITIES = new Set(['calgary']); // not licensed in Alberta
const tc = (s) => String(s || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const lc = (s) => String(s || '').toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
const clean = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const noCopy = (r) => clean([r.neighbourhood_copy, r.seo_long, r.seo_intro].filter(Boolean).join(' ')).length < 200;
const PJ = '_area-guides-preview.json', PM = '_area-guides-preview.md';

if (has('--write')) {
  const rows = JSON.parse(fs.readFileSync(PJ, 'utf8')).filter((r) => r.guide && r.more);
  let n = 0;
  for (const r of rows) {
    const { data: cur } = await sb.from('area_boundaries').select('neighbourhood_copy,seo_long,intro_copy').eq('id', r.id).maybeSingle();
    const upd = {};
    if (!clean(cur?.neighbourhood_copy)) upd.neighbourhood_copy = r.guide;
    if (!clean(cur?.seo_long)) upd.seo_long = r.more;
    const ci = clean(cur?.intro_copy); if (r.intro && (!ci || ci.length < 60 || /^browse homes for sale in/i.test(ci))) upd.intro_copy = r.intro;
    if (!Object.keys(upd).length) continue;
    const { error } = await sb.from('area_boundaries').update(upd).eq('id', r.id);
    if (error) { console.error('failed', r.city, r.slug, error.message); continue; } n++;
  }
  console.log(`saved copy for ${n} of ${rows.length} areas`); process.exit(0);
}

let q = sb.from('area_boundaries').select('*'); if (cityArg) q = q.eq('city', cityArg);
const { data: areas, error } = await q; if (error) { console.error(error.message); process.exit(1); }
const SKIP_SLUGS = new Set(['west-arm-south-slocan']); // duplicate of west-arm-and-south-slocan
const targets = areas.filter((r) => noCopy(r) && !SKIP_CITIES.has(lc(r.city)) && !SKIP_SLUGS.has(String(r.area_slug)));
const byCity = {}; targets.forEach((r) => { byCity[r.city] = (byCity[r.city] || 0) + 1; });
console.log(`${targets.length} area pages with no copy\n`); Object.entries(byCity).sort((a, b) => b[1] - a[1]).forEach(([c, n]) => console.log(String(c).padEnd(20), n));
if (!has('--preview') && !has('--retry')) { console.log('\nRun with --preview to draft them (no database writes).'); process.exit(0); }

// active listings, once
const listings = [];
for (let i = 0; ; i += 1000) {
  const { data, error: e } = await sb.from('listing_rows').select('normalized_city,normalized_type,normalized_area,price,beds,year_built,waterfront,view_type,lot_size_sqft,lot_size_acres,has_suite').eq('status', 'A').is('off_market_at', null).order('id').range(i, i + 999);
  if (e) { console.error(e.message); process.exit(1); } listings.push(...data); if (data.length < 1000) break;
}
const med = (a) => { const s = a.filter((x) => x > 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
function facts(r) {
  const names = new Set([lc(r.area_name), lc(r.area_slug)].filter(Boolean));
  const L = listings.filter((x) => names.has(lc(x.normalized_area)));
  const types = {}; L.forEach((x) => { const t = lc(x.normalized_type) || 'other'; types[t] = (types[t] || 0) + 1; });
  const acres = L.map((x) => Math.max(Number(x.lot_size_acres) || 0, (Number(x.lot_size_sqft) || 0) / 43560));
  const yrs = L.map((x) => Number(x.year_built) || 0).filter((y) => y > 1850);
  return {
    active_listings: L.length,
    property_types: types,
    typical_price_band: L.length ? (med(L.map((x) => Number(x.price))) < 500000 ? 'below the local average' : med(L.map((x) => Number(x.price))) < 1000000 ? 'mid-range' : 'upper end') : null,
    homes_built: yrs.length ? `${Math.min(...yrs)} to ${Math.max(...yrs)}, most around ${med(yrs)}` : null,
    acreage_listings: acres.filter((a) => a >= 1).length,
    waterfront_listings: L.filter((x) => x.waterfront === true).length,
    view_listings: L.filter((x) => clean(x.view_type)).length,
    listings_with_suites: L.filter((x) => x.has_suite === true).length,
  };
}
async function census(r) {
  const { data } = await sb.from('neighbourhood_census_data').select('population_2021,pop_change_pct,median_age,pct_owned').ilike('city', String(r.city)).eq('slug', String(r.area_slug).toLowerCase()).limit(1);
  return data?.[0] || null;
}
async function ask(prompt) {
  for (let t = 1; ; t++) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }) });
      const j = await res.json(); if (!res.ok) throw new Error(j?.error?.message || res.status);
      const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      const m = text.match(/\{[\s\S]*\}/); if (!m) throw new Error('no JSON (' + (j.stop_reason || '') + ')');
      return JSON.parse(m[0]);
    } catch (e) { if (t >= 3) throw e; await new Promise((ok) => setTimeout(ok, 2000 * t)); }
  }
}
function prompt(r, f, c) {
  const name = r.area_name || tc(r.area_slug), city = tc(r.city);
  return `You write neighbourhood guides for a British Columbia real estate website. Write the copy for the "${name}" area page (in or near ${city}, BC).

DATA FROM OUR OWN DATABASE (trust this; use it for anything about housing):
${JSON.stringify({ current_listings: f, census: c }, null, 1)}

Rules:
- This copy is permanent; the listings change weekly. Use the listing data only to describe the area's general housing character in timeless terms (e.g. "mostly detached homes on larger lots, many from the 1970s to 1990s", "acreage and land are common", "suites turn up in some homes").
- NEVER describe current inventory: no "currently", "right now", "at the moment", "for sale now", "today", "one listing", "a handful of listings", no counts, and never describe a single property. Never say there is no data or no listings.
- If the listing data is thin (under 5 listings), describe the housing only in general hedged terms typical of that kind of area ("tends to be", "expect"), or leave housing detail out.
- Location and lifestyle: only well-established facts you are confident about (where it sits relative to ${city}, major landmarks, lakes, rivers, highways, ski hills, parks). If you are not sure about something specific (school names, street names, businesses, distances), leave it out and stay general.
- No prices, no dollar figures, no listing counts, no dates or years except "built in the 1970s"-style housing eras. Numbers go stale.
- Plain, specific, warm but not salesy. No: nestled, boasts, vibrant, perfect, hidden gem, charming, idyllic, paradise. Canadian spelling.
- Write for buyers deciding whether this area suits them: what it's like, what housing you'll find, who it suits, trade-offs.

Return ONLY JSON:
{"intro": "20-40 words, one or two sentences, for under the page title. Do not start with '${name} is'.",
 "guide": "Two or three paragraphs, 120-180 words total, separated by a blank line (\\n\\n). What the area is like and the housing.",
 "more": "Two or three paragraphs, 120-180 words total, separated by \\n\\n. Who it suits, everyday life, trade-offs, how it compares with nearby areas. Must not repeat the guide."}`;
}

let todo = targets; const kept = [];
if (has('--retry') && fs.existsSync(PJ)) { const prev = JSON.parse(fs.readFileSync(PJ, 'utf8')); kept.push(...prev.filter((o) => o.guide)); const ok = new Set(kept.map((o) => o.id)); todo = todo.filter((r) => !ok.has(r.id)); console.log(`\nretrying ${todo.length}, keeping ${kept.length}`); }
const out = [...kept];
for (let i = 0; i < todo.length; i += 3) {
  const batch = todo.slice(i, i + 3);
  out.push(...await Promise.all(batch.map(async (r) => {
    const base = { id: r.id, city: r.city, slug: r.area_slug, name: r.area_name || tc(r.area_slug) };
    try { const f = facts(r), c = await census(r); const j = await ask(prompt(r, f, c)); return { ...base, listings: f.active_listings, census: !!c, intro: clean(j.intro), guide: String(j.guide || '').trim(), more: String(j.more || '').trim() }; }
    catch (e) { return { ...base, error: String(e.message || e) }; }
  })));
  process.stdout.write(`\rdrafted ${out.length - kept.length}/${todo.length}`);
}
fs.writeFileSync(PJ, JSON.stringify(out, null, 2));
fs.writeFileSync(PM, '# Draft area guides (review; edit the .json if needed; then run --write)\n\n' + out.map((o) => `## ${tc(o.city)} / ${o.name} (\`${o.slug}\`)\n_data: ${o.listings ?? '?'} active listings, census: ${o.census ? 'yes' : 'no'}_\n\n${o.error ? 'ERROR: ' + o.error : `**Intro:** ${o.intro}\n\n**Guide:**\n\n${o.guide}\n\n**More:**\n\n${o.more}`}\n`).join('\n---\n\n'));
console.log(`\n\nwrote ${PM} and ${PJ}. Nothing saved to the database yet.`);
