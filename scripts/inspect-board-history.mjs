// Read-only: how was Nanaimo's pre-2024 asking history (board_listings) loaded? Compare with Parksville.
// node --env-file=.env scripts/inspect-board-history.mjs
import { createClient } from '@supabase/supabase-js';
const sb = createClient(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function all(build) { const out = []; for (let a = 0; ; a += 1000) { const { data, error } = await build(a, a + 999); if (error) throw new Error(error.message); out.push(...data); if (data.length < 1000) return out; } }
const tally = (rows, f) => Object.entries(rows.reduce((m, r) => { const k = f(r); m[k] = (m[k] || 0) + 1; return m; }, {})).sort();
for (const city of ['nanaimo', 'lantzville', 'parksville', 'qualicum beach']) {
  const rows = await all((a, b) => sb.from('board_listings').select('*').ilike('city', city).lt('list_date', '2024-09-01').range(a, b));
  console.log(`\n== ${city}: ${rows.length} board_listings listed before Sep 2024`);
  if (!rows.length) continue;
  console.log('columns:', Object.keys(rows[0]).join(', '));
  console.log('by list year:', tally(rows, r => String(r.list_date).slice(0, 4)).map(([k, v]) => `${k}:${v}`).join(' '));
  console.log('last_status:', tally(rows, r => r.last_status).map(([k, v]) => `${k}:${v}`).join(' '));
  console.log('board_id:', tally(rows, r => r.board_id).map(([k, v]) => `${k}:${v}`).join(' '), '| has lat:', rows.filter(r => r.lat).length, '| has area:', rows.filter(r => r.normalized_area).length, '| excluded:', rows.filter(r => r.excluded).length);
  console.log('loaded (updated_at day):', tally(rows, r => String(r.updated_at).slice(0, 10)).slice(-6).map(([k, v]) => `${k}:${v}`).join(' '));
  const ids = rows.map(r => String(r.mls_number)); let inCma = 0;
  for (let i = 0; i < ids.length; i += 300) { const { data } = await sb.from('cma_sales').select('mls_no').in('mls_no', ids.slice(i, i + 300)); inCma += (data || []).length; }
  console.log(`in cma_sales: ${inCma} of ${rows.length}`);
  console.log('sample:', JSON.stringify(rows[0]).slice(0, 400));
}
const { data: t } = await sb.from('market_ticks').select('ticker, day, backfilled').in('ticker', ['NAN', 'PAR']).order('day').limit(3);
const { data: tp } = await sb.from('market_ticks').select('ticker, day').eq('ticker', 'PAR').order('day').limit(1);
console.log('\nfirst ticks:', JSON.stringify(t), 'PAR first:', JSON.stringify(tp));
