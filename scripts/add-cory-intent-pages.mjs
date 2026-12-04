// add-cory-intent-pages: sets Cory Van Wormer's demo site to Parksville and adds four intent pages with his own copy.
// Dry run:  node scripts/add-cory-intent-pages.mjs
// Write:    node scripts/add-cory-intent-pages.mjs --go
// Skips any slug his site already has, so it's safe to run again.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const go = process.argv.includes("--go");
const DOMAIN = "coryvanwormer.bc.realestate";

const PAGES = [
  {
    slug: "qualicum-beach-waterfront-homes",
    area: "qualicum beach",
    lifestyle_angle: "intent",
    requires_waterfront: true,
    waterfront_type: "oceanfront",
    hero_heading: "Qualicum Beach Waterfront Homes",
    intro_copy:
      "Walk-on beach, tide pools at your door and sunsets over the Strait. These are the Qualicum Beach homes that sit right on the water. Waterfront here rarely comes up and tends to move quickly when it's priced right, so it pays to see new listings the day they hit. Ask me about bank stability, foreshore setbacks and what to check before you write an offer.",
    seo_title: "Qualicum Beach Waterfront Homes for Sale | Cory Van Wormer",
    meta_description:
      "Oceanfront homes for sale in Qualicum Beach, BC. See every waterfront listing and get alerts when new ones come up, with local advice from Cory Van Wormer.",
  },
  {
    slug: "nanoose-bay-ocean-view-homes",
    area: "nanoose",
    lifestyle_angle: "intent",
    requires_ocean_view: true,
    hero_heading: "Nanoose Bay Ocean View Homes",
    intro_copy:
      "From Fairwinds to the Nanoose peninsula, these homes come with a view of the water without the waterfront price tag. Expect quiet streets, golf and marinas close by, and a short drive into Parksville or Nanaimo. Views vary a lot from lot to lot, so I'm happy to tell you what a listing's photos don't.",
    seo_title: "Nanoose Bay Ocean View Homes for Sale | Cory Van Wormer",
    meta_description:
      "Ocean view homes for sale in Nanoose Bay and Fairwinds, BC. Browse current listings and get new ones first, with local insight from Cory Van Wormer.",
  },
  {
    slug: "parksville-condos",
    area: "",
    property_type: "condo",
    lifestyle_angle: "category",
    hero_heading: "Parksville & Qualicum Condos",
    intro_copy:
      "A lock-and-leave lifestyle steps from the beach. Condos across Parksville and Qualicum Beach suit downsizers, snowbirds and first-time buyers alike. Strata fees, rental rules and age restrictions differ a lot from building to building, so I'll help you sort the good fits from the surprises before you book a showing.",
    seo_title: "Parksville & Qualicum Beach Condos for Sale | Cory Van Wormer",
    meta_description:
      "Condos for sale in Parksville and Qualicum Beach, BC. Compare current listings, strata details and new arrivals with Cory Van Wormer.",
  },
  {
    slug: "parksville-homes-under-700k",
    area: "",
    property_type: "house",
    price_max: 700000,
    lifestyle_angle: "category",
    hero_heading: "Parksville Area Homes Under $700K",
    intro_copy:
      "Detached homes across Parksville, Qualicum Beach and the surrounding Oceanside area, all under $700K. This is where first homes, downsizes and smart investments happen. The best values often sit just outside town or need a little updating. I'll point out which ones are worth a closer look.",
    seo_title: "Parksville Homes for Sale Under $700K | Cory Van Wormer",
    meta_description:
      "Houses for sale under $700,000 in Parksville, Qualicum Beach and Oceanside, BC. See every listing in your budget with Cory Van Wormer.",
  },
];

const { data: site, error: se } = await sb.from("sites").select("id, domain, city, primary_city").eq("domain", DOMAIN).maybeSingle();
if (se || !site) { console.error("Can't find " + DOMAIN, se?.message || ""); process.exit(1); }
console.log(`Site: ${site.domain}  city=${site.city}  primary_city=${site.primary_city}`);

if (site.city !== "parksville" || site.primary_city !== "parksville") {
  console.log("  -> will set city and primary_city to parksville (currently Nanaimo, so his homepage and ticker show the wrong market)");
  if (go) {
    const { error } = await sb.from("sites").update({ city: "parksville", primary_city: "parksville" }).eq("id", site.id);
    console.log(error ? "  FAILED: " + error.message : "  updated");
  }
}

const { data: have } = await sb.from("intent_pages").select("slug").eq("site_id", site.id);
const taken = new Set((have || []).map((p) => p.slug));
let ok = 0;
for (const p of PAGES) {
  if (taken.has(p.slug)) { console.log(`skip (already there)  /parksville/${p.slug}`); continue; }
  if (!go) { console.log(`would add  /parksville/${p.slug}  "${p.hero_heading}"`); continue; }
  const row = {
    site_id: site.id, city: "parksville", is_published: true,
    property_type: null, price_min: null, price_max: null, requires_waterfront: false, requires_ocean_view: false, waterfront_type: null,
    ...p,
  };
  const { error } = await sb.from("intent_pages").insert(row);
  if (error) console.log(`FAILED ${p.slug}: ${error.message}`); else { ok++; console.log(`added  /parksville/${p.slug}`); }
}
console.log(go ? `\nDone: ${ok} added. See them at https://${DOMAIN}/parksville/<slug>` : "\nDry run. Add --go to write.");
