import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: site } = await sb.from("sites").select("*").eq("domain", "coryvanwormer.bc.realestate").single();
const hits = (tbl, row) => Object.entries(row || {}).filter(([k, v]) => /fitness|Seaview|Lantzville|Real Broker|460/i.test(JSON.stringify(v))).forEach(([k, v]) => console.log(tbl, k, "=", JSON.stringify(v).slice(0, 300)));
hits("sites", site);
const { data: agents } = await sb.from("agents").select("*").eq("site_id", site.id);
for (const a of agents || []) hits("agents#" + a.id, a);
