// sold-sync-v1: nightly trigger for sold-sync-background (10:40 UTC, early morning in BC)
import type { Config } from "@netlify/functions";

export default async () => {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || "";
  try {
    const res = await fetch(`${base}/.netlify/functions/sold-sync-background`, {
      method: "POST",
      headers: { "x-cron-secret": process.env.CRON_SECRET || "" },
    });
    console.log("sold-sync-background triggered:", res.status);
  } catch (e) {
    console.error("could not trigger sold-sync-background", e);
  }
  return new Response("triggered");
};

export const config: Config = { schedule: "40 10 * * *" };