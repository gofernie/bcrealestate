import { tracked } from "../../src/lib/systemBeat"; // system-status-v1
// sold-sync-v1: nightly sold-listings sync (last month + this month). Triggered by sold-sync-schedule.
import { importSoldHistory } from "../../src/lib/listings/importSoldHistory";

const run = async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("x-cron-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  try {
    const result = await importSoldHistory({ start });
    console.log("sold sync done", start, result);
  } catch (e) {
    console.error("sold sync failed", e);
    return new Response(String((e as any)?.message || e), { status: 500 });
  }
  return new Response("ok");
};

export default tracked("sold-sync", run); // system-status-v1
