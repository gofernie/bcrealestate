// cma-fe-map-v1: map of Fernie sales that sit outside every area polygon (still "Fe Fernie" etc.), with the polygons.
// Usage: node --env-file=.env scripts/map-fe-unassigned.mjs   -> writes data/cma-fernie/unassigned-map.html
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const coords = new Map();
for (const r of parse(fs.readFileSync('data/cma-fernie/fernie_coords.csv', 'utf8'), { columns: true, skip_empty_lines: true })) {
  const lat = Number(r.lat), lng = Number(r.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) coords.set(String(r.mls), [lat, lng]);
}
const { data: polys, error: pe } = await sb.from('area_boundaries').select('area_slug, area_name, polygon_geojson').eq('city', 'fernie');
if (pe) throw new Error(pe.message);
const seen = new Set(), shapes = [];
for (const p of polys || []) { if (seen.has(p.area_slug)) continue; seen.add(p.area_slug); shapes.push({ name: p.area_name, g: typeof p.polygon_geojson === 'string' ? JSON.parse(p.polygon_geojson) : p.polygon_geojson }); }

const sales = [];
for (let a = 0; ; a += 1000) {
  const { data, error } = await sb.from('cma_sales').select('*').ilike('sub_area', 'Fe %').range(a, a + 999);
  if (error) throw new Error(error.message);
  sales.push(...data); if (data.length < 1000) break;
}
const named = new Set(shapes.map((s) => `Fe ${s.name}`));
const pick = (r, ...ks) => { for (const k of ks) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
const pts = [];
for (const s of sales) {
  const c = coords.get(String(s.mls_no)); if (!c) continue;
  pts.push({ c, out: !named.has(s.sub_area), a: s.sub_area.replace(/^Fe /, ''), mls: s.mls_no,
    addr: String(pick(s, 'address', 'street_address', 'full_address', 'addr')), p: pick(s, 'price_sold', 'sold_price'), d: String(pick(s, 'date_sold', 'sold_date')).slice(0, 10), t: String(pick(s, 'prop_type', 'property_type', 'type')) });
}
const nOut = pts.filter((p) => p.out).length;
const byArea = {}; for (const p of pts.filter((p) => p.out)) byArea[p.a] = (byArea[p.a] || 0) + 1;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Fernie sales outside polygons</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css"><script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0;font-family:system-ui,sans-serif}#k{position:absolute;top:10px;right:10px;z-index:999;background:#fff;padding:10px 12px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.2);font-size:13px;max-width:260px}#k label{display:block;margin-top:4px}</style></head>
<body><div id="m"></div><div id="k"><b>${nOut} of ${pts.length} sales outside every polygon</b><br>${Object.entries(byArea).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join('<br>')}
<label><input type="checkbox" id="showIn"> show assigned sales (grey)</label></div>
<script>
const P=${JSON.stringify(pts)}, S=${JSON.stringify(shapes)};
const m=L.map('m').setView([49.505,-115.06],13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(m);
const cols=['#1f77b4','#2ca02c','#9467bd','#8c564b','#e377c2','#17becf','#bcbd22','#ff7f0e','#7f7f7f'];
S.forEach((s,i)=>L.geoJSON(s.g,{style:{color:cols[i%cols.length],weight:2,fillOpacity:.08}}).bindTooltip(s.name,{sticky:true}).addTo(m));
const pop=p=>'<b>'+(p.addr||p.mls)+'</b><br>MLS '+p.mls+'<br>'+p.a+(p.t?' · '+p.t:'')+'<br>'+(p.p?'$'+Number(p.p).toLocaleString():'')+(p.d?' · '+p.d:'');
const inL=L.layerGroup(), outL=L.layerGroup().addTo(m), b=[];
P.forEach(p=>{ if(p.out){L.circleMarker(p.c,{radius:5,color:'#c0392b',fillColor:'#e74c3c',fillOpacity:.8,weight:1}).bindPopup(pop(p)).addTo(outL);b.push(p.c);} else L.circleMarker(p.c,{radius:3,color:'#888',fillOpacity:.5,weight:0,fillColor:'#888'}).bindPopup(pop(p)).addTo(inL); });
if(b.length) m.fitBounds(b,{padding:[30,30]});
document.getElementById('showIn').onchange=e=>e.target.checked?inL.addTo(m):m.removeLayer(inL);
</script></body></html>`;
fs.writeFileSync('data/cma-fernie/unassigned-map.html', html);
console.log(`Wrote data/cma-fernie/unassigned-map.html (${nOut} outside, ${pts.length} mapped)`);
console.table(Object.entries(byArea).map(([area, n]) => ({ area, n })));
