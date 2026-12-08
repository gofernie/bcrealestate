import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const about_text = "I help buyers and sellers across Parksville, Qualicum Beach and the Oceanside area make confident moves. Every week I break down what's happening in our local market: new listings, sales and price changes, so you always know where things stand. Whether you're buying your first home, downsizing to the coast or getting ready to sell, I'll give you straight answers and the local context the listing photos don't show.";
const about_facts = [
  { label: "Home base", value: "Parksville & Qualicum Beach" },
  { label: "Brokerage", value: "Real Broker" },
  { label: "Known for", value: "Weekly market updates" },
  { label: "Helps with", value: "Buying, selling, downsizing" },
];
const { error } = await sb.from("sites").update({ city: "parksville", primary_city: "parksville", about_text, about_facts }).eq("domain", "coryvanwormer.bc.realestate");
console.log(error ? "FAILED: " + error.message : "Updated: city, bio, facts");
