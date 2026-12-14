// Runs automatically after every successful Netlify deploy.
// warm-parallel-v1: one background warmer per domain, all at once. They used to run one domain after another
// inside a single 15-minute background run, so later domains (fernie.homes) were often still cold, or never reached.
const HOSTS = ["fernie.homes", "bc.realestate", "parksville.homes", "chriscrump.com", "nanaimomobiles.com"];
export const handler = async () => {
  const results = await Promise.allSettled([
    ...HOSTS.map((h) => fetch(`https://bc.realestate/.netlify/functions/cache-warm-background?host=${h}&deploy=1`, { method: "POST" }).then((r) => `${h}: ${r.status}`)),
    // warm-agents-v1: plus one gentle run that walks every other agent site's top pages
    fetch(`https://bc.realestate/.netlify/functions/cache-warm-background?agents=1&deploy=1`, { method: "POST" }).then((r) => `agent sites: ${r.status}`),
  ]);
  console.log("cache warm triggered:\n" + results.map((r) => (r.status === "fulfilled" ? r.value : `failed: ${String(r.reason)}`)).join("\n"));
  return { statusCode: 200, body: "ok" };
};
