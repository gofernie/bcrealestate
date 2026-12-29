import { tracked } from "../../src/lib/systemBeat"; // system-status-v1
// morning-text v1: daily "Do today" text to opted-in agents (sites.morning_text_to). 14:30 UTC = 6:30am Pacific / 7:30am Mountain in winter.
const run = async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/morning-run`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" } /* astro-origin-fix-v1: a POST with no content-type and no Origin is blocked (403) by Astro's cross-site check */);
  console.log("morning-run", r.status, (await r.text()).slice(0, 3000));
  return new Response(r.ok ? "ok" : `${r.status} from the site`, { status: r.ok ? 200 : 500 });
};
export const config = { schedule: "30 14 * * *" };

export default tracked("morning", run); // system-status-v1
