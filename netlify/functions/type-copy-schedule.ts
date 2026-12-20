import type { Config } from "@netlify/functions";
import { listTypePageCities } from "../../src/lib/copy/generateTypeCopy";

// Monthly: first Monday of each month, 09:00 UTC. Queues one background job per city.
// copy-monthly-v1: the cron still fires every Monday (cron can't say "first Monday"), and skips unless it's the 1st-7th.
export default async () => { return new Response("disabled"); // copy-ai-off-v1
  if (new Date().getUTCDate() > 7) { console.log("Type copy: not the first Monday of the month, skipping"); return new Response("skipped"); }
  const origin = process.env.URL || "https://bc.realestate";
  const cities = await listTypePageCities();
  for (const city of cities) {
    await fetch(`${origin}/.netlify/functions/type-copy-background?city=${encodeURIComponent(city)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
  }
  console.log(`Type copy queued for ${cities.length} cities`);
  return new Response(`queued ${cities.length}`);
};

// copy-ai-off-v1: monthly AI rewrite of property-type page copy turned off (Dec 2026); copy is written by hand now
// export const config: Config = { schedule: "0 9 * * 1" };
