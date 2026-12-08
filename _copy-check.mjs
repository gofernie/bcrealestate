import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: site } = await sb.from("sites").select("*").eq("domain", "coryvanwormer.bc.realestate").single();
const re = /Find a|Love where you live|curated place|NANAIMO REAL ESTATE|Nanaimo Real Estate/i;
for (const [k, v] of Object.entries(site)) if (re.test(JSON.stringify(v))) console.log("sites." + k, "=", JSON.stringify(v).slice(0, 400));
console.log("--- all text-ish site fields mentioning nanaimo ---");
for (const [k, v] of Object.entries(site)) if (/nanaimo/i.test(JSON.stringify(v)) && !/hero_images|hero_library/.test(k)) console.log("sites." + k, "=", JSON.stringify(v).slice(0, 200));
