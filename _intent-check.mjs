import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: s } = await sb.from("sites").select("id,domain,city,primary_city").ilike("domain", "%cory%");
console.log("Cory site:", s);
const { data: sites } = await sb.from("sites").select("id,domain");
const dom = Object.fromEntries(sites.map(x => [x.id, x.domain]));
const { data } = await sb.from("intent_pages").select("slug,city,area,property_type,view_type,requires_waterfront,requires_ocean_view,waterfront_type,price_min,price_max,beds_min,lifestyle_angle,site_id,polygon_geojson").in("city", ["parksville", "qualicum-beach", "qualicum beach"]);
console.table(data.map(r => ({ site: dom[r.site_id], slug: r.slug, city: r.city, area: r.area, type: r.property_type, view: r.view_type, wf: r.requires_waterfront ? r.waterfront_type : "", ocean: r.requires_ocean_view, price: [r.price_min, r.price_max].join("-"), beds: r.beds_min, kind: r.lifestyle_angle, poly: !!r.polygon_geojson })));
