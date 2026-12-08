// read-only: how much Fernie data the CMA can see
import { createClient } from '@supabase/supabase-js';
const sb = createClient(process.env.PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const c = async (t, build) => { const q = build(sb.from(t).select('*', { count: 'exact', head: true })); const { count, error } = await q; return error ? 'ERR ' + error.message : count; };
const since = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
console.log('sold_listings fernie (all):', await c('sold_listings', (q) => q.or('city.ilike.fernie,market_city.ilike.fernie')));
console.log('sold_listings fernie (last 2 yrs):', await c('sold_listings', (q) => q.or('city.ilike.fernie,market_city.ilike.fernie').gte('sold_date', since)));
console.log('listing_rows fernie:', await c('listing_rows', (q) => q.or('city.ilike.fernie,normalized_city.ilike.fernie')));
console.log('listing_rows fernie active:', await c('listing_rows', (q) => q.or('city.ilike.fernie,normalized_city.ilike.fernie').eq('status', 'A')));
console.log('cma_sales Fe (last 2 yrs):', await c('cma_sales', (q) => q.ilike('sub_area', 'Fe %').gte('date_sold', since)));
const { data } = await sb.from('sites').select('id, site_name, primary_city').in('id', ['e426fde3-e6cb-4c83-ae5e-595c2a55790d', 'a96241db-52b1-4488-a2d1-f70b70285f56']);
console.log('sites:', JSON.stringify(data));
