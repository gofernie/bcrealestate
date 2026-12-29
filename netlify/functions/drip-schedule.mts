import { tracked } from "../../src/lib/systemBeat"; // system-status-v1
// crm-plans v1: once a day (~8am Pacific) send due plan emails / queue review ones
const run = async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/drip-run`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" } /* astro-origin-fix-v1: a POST with no content-type and no Origin is blocked (403) by Astro's cross-site check */);
  console.log("drip-run", r.status, (await r.text()).slice(0, 3000));
  return new Response(r.ok ? "ok" : `${r.status} from the site`, { status: r.ok ? 200 : 500 });
};
export const config = { schedule: "7 16 * * *" };

export default tracked("drip", run); // system-status-v1
