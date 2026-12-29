// system-status-v1: checks every system and sends an alert when one is failing (see src/lib/systemStatus.ts)
import { tracked } from "../../src/lib/systemBeat";
const run = async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/system-watch`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" });
  const t = (await r.text()).slice(0, 1000);
  console.log("system-watch", r.status, t);
  return new Response(r.ok ? "ok" : t, { status: r.ok ? 200 : 500 });
};
export default tracked("system-watch", run);
export const config = { schedule: "*/15 * * * *" };
