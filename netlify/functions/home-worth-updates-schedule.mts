// home-worth-funnel v1: once a day (~9:20am Pacific) send due neighbourhood updates to home-value leads who opted in
export default async () => {
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/api/home-worth-updates-run`, { method: "POST", headers: { "x-drip-secret": process.env.DRIP_SECRET || "", "content-type": "application/json" }, body: "{}" } /* astro-origin-fix-v1: a POST with no content-type and no Origin is blocked (403) by Astro's cross-site check */);
  console.log("home-worth-updates-run", r.status, (await r.text()).slice(0, 3000));
  return new Response("ok");
};
export const config = { schedule: "20 17 * * *" };
