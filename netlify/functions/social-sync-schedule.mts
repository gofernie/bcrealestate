import { tracked } from "../../src/lib/systemBeat"; // system-status-v1
// social-connect-v1: every hour, check connected Facebook Pages and Instagram accounts that haven't been checked in the last 50 minutes.
const run = async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/social-sync-run`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" });
  console.log("social-sync-run", r.status, (await r.text()).slice(0, 2000));
  return new Response(r.ok ? "ok" : `${r.status} from the site`, { status: r.ok ? 200 : 500 });
};
export const config = { schedule: "23 * * * *" };

export default tracked("social-sync", run); // system-status-v1
