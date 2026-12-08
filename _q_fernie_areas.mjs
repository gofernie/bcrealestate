import { createClient } from '@supabase/supabase-js';
const sb = createClient(process.env.PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from('area_boundaries').select('city, area_slug, area_name, site_id, polygon_geojson').ilike('city','%fernie%');
if (error) { console.log('ERR', error.message); process.exit(); }
for (const r of data) { const g = typeof r.polygon_geojson==='string'?JSON.parse(r.polygon_geojson):r.polygon_geojson; console.log(r.city, '|', r.area_slug, '|', r.area_name, '|', r.site_id, '|', g?.type || g?.geometry?.type || (g?'?':'none'), JSON.stringify(g||'').length); }
