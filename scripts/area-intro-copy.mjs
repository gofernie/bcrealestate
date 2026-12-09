// area-intro-v1: one- or two-sentence hero intros for area pages whose intro is thin ("Browse homes for sale in X.").
// Written from each area's own existing guide copy (no invented facts, no numbers that go stale).
//   node scripts/area-intro-copy.mjs                 -> count thin intros per city (no AI, no writes)
//   node scripts/area-intro-copy.mjs --preview       -> draft intros with Claude into _area-intros-preview.md/.json (no writes)
//   node scripts/area-intro-copy.mjs --preview --city fernie   -> just one city
//   node scripts/area-intro-copy.mjs --write         -> save the reviewed drafts from _area-intros-preview.json to area_boundaries.intro_copy
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const cityArg = args.includes('--city') ? args[args.indexOf('--city') + 1] : '';
const tc = (s) => String(s || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const clean = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const isThin = (r) => { const t = clean(r.intro_copy || r.short_description); return !t || t.length < 60 || /^browse homes for sale in/i.test(t); };
const PREVIEW_JSON = '_area-intros-preview.json', PREVIEW_MD = '_area-intros-preview.md';

if (has('--write')) {
  const rows = JSON.parse(fs.readFileSync(PREVIEW_JSON, 'utf8')).filter((r) => r.intro);
  let n = 0;
  for (const r of rows) { const { error } = await sb.from('area_boundaries').update({ intro_copy: r.intro }).eq('id', r.id); if (error) { console.error('failed', r.city, r.slug, error.message); continue; } n++; }
  console.log(`saved ${n} of ${rows.length} intros to area_boundaries.intro_copy`);
  process.exit(0);
}

let q = sb.from('area_boundaries').select('*');
if (cityArg) q = q.eq('city', cityArg);
const { data, error } = await q;
if (error) { console.error(error.message); process.exit(1); }
const thin = (data || []).filter(isThin);
const byCity = {};
for (const r of thin) { const src = clean([r.neighbourhood_copy, r.seo_long, r.seo_intro].filter(Boolean).join(' ')); const k = r.city || '?'; byCity[k] ??= { thin: 0, withSource: 0, noSource: 0 }; byCity[k].thin++; src.length >= 200 ? byCity[k].withSource++ : byCity[k].noSource++; }
console.log(`${data.length} area pages, ${thin.length} with a thin intro\n`);
console.log('city'.padEnd(22), 'thin', 'can-write', 'no-source');
for (const [c, v] of Object.entries(byCity).sort((a, b) => b[1].thin - a[1].thin)) console.log(c.padEnd(22), String(v.thin).padStart(4), String(v.withSource).padStart(9), String(v.noSource).padStart(9));
if (!has('--preview') && !has('--retry')) { console.log('\nRun with --preview to draft intros for the "can-write" ones (no database writes).'); process.exit(0); }

let todo = thin.map((r) => ({ r, src: clean([r.neighbourhood_copy, r.seo_long, r.seo_intro].filter(Boolean).join(' ')) })).filter((x) => x.src.length >= 200);
// --retry: keep the good drafts, redo only the empty ones
const kept = [];
if (has('--retry') && fs.existsSync(PREVIEW_JSON)) { const prev = JSON.parse(fs.readFileSync(PREVIEW_JSON, 'utf8')); const good = new Set(prev.filter((o) => o.intro).map((o) => o.id)); kept.push(...prev.filter((o) => o.intro)); todo = todo.filter((x) => !good.has(x.r.id)); console.log(`\nretrying ${todo.length}, keeping ${kept.length}`); }
async function draft(r, src, tries = 3) {
  for (let t = 1; ; t++) { try { return await draftOnce(r, src); } catch (e) { if (t >= tries) throw e; await new Promise((ok) => setTimeout(ok, 1500 * t)); } }
}
async function draftOnce(r, src) {
  const name = r.area_name || tc(r.area_slug);
  const prompt = `Write the one- or two-sentence intro that sits under the heading "${name} Real Estate" on a real estate website page for ${name}, a neighbourhood in ${tc(r.city)}, British Columbia.\n\nUse ONLY facts found in this existing description of the area:\n"""${src.slice(0, 4000)}"""\n\nRules: 20 to 40 words. Plain, specific, warm but not salesy. Say what the area is like and who it suits. No prices, no numbers, no dates. No words like nestled, boasts, vibrant, perfect, hidden gem. Canadian spelling. Do not start with the area name followed by "is". Output only the intro text.`;
  const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 1000, messages: [{ role: 'user', content: prompt }] }) });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || res.status);
  const text = clean((j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(' ')).replace(/^"|"$/g, '');
  if (!text) throw new Error('empty reply (' + (j.stop_reason || 'no text') + ')');
  return text;
}
const out = [...kept];
for (let i = 0; i < todo.length; i += 4) {
  const batch = todo.slice(i, i + 4);
  const done = await Promise.all(batch.map(async ({ r, src }) => { try { return { id: r.id, city: r.city, slug: r.area_slug, name: r.area_name || tc(r.area_slug), old: clean(r.intro_copy), intro: await draft(r, src) }; } catch (e) { return { id: r.id, city: r.city, slug: r.area_slug, name: r.area_name, intro: '', error: String(e.message || e) }; } }));
  out.push(...done); process.stdout.write(`\rdrafted ${out.length - kept.length}/${todo.length}`);
}
fs.writeFileSync(PREVIEW_JSON, JSON.stringify(out, null, 2));
fs.writeFileSync(PREVIEW_MD, '# Draft area intros (review, edit the .json if needed, then run --write)\n\n' + out.map((o) => `**${tc(o.city)} / ${o.name}** (\`${o.slug}\`)\n${o.intro || 'ERROR: ' + o.error}\n`).join('\n'));
console.log(`\n\nwrote ${PREVIEW_MD} and ${PREVIEW_JSON}. Nothing saved to the database yet.`);
