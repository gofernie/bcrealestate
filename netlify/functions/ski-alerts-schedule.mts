import { tracked } from "../../src/lib/systemBeat"; // system-status-v1
// ski-alerts-v1: every 5 minutes from 6am to 6pm Mountain (12:00-23:55 UTC), check the Fernie feed and push alerts.
const run = async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/ski-alerts-run`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" } /* astro-origin-fix-v1: a POST with no content-type and no Origin is blocked (403) by Astro's cross-site check */);
  console.log("ski-alerts-run", r.status, (await r.text()).slice(0, 2000));
  return new Response(r.ok ? "ok" : `${r.status} from the site`, { status: r.ok ? 200 : 500 });
};
export const config = { schedule: "*/5 0-3,12-23 * * *" }; // forecast-powder-v1: evenings too (0-3 UTC = 5-9pm Mountain)

export default tracked("ski-alerts", run); // system-status-v1
