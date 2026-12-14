// Background function (up to 15 min): warms the CDN cache after each deploy.
// warm-multihost-v1: every public domain serves its own sitemap, so warm each one (was bc.realestate only)
const HOSTS = ["https://bc.realestate", "https://parksville.homes", "https://chriscrump.com", "https://fernie.homes", "https://nanaimomobiles.com"];
const PRIORITY: Record<string, string[]> = { "https://bc.realestate": ["/greater-victoria", "/greater-victoria/areas"] };
const MAX_PAGES = 1200; // per domain: city pages + every type/area page (listing detail pages stay on-demand)
const CONCURRENCY = 2; // warm-parallel-v2: five sites warm at once now, so 2 each (10 total, close to the old 8) - 8 each overloaded the database
const UA = { "user-agent": "cache-warmer" };

async function pathsFromSitemap(base: string): Promise<string[]> {
  const paths = new Set<string>(["/", ...(PRIORITY[base] || [])]);
  const second: string[] = [];
  try {
    let res = await fetch(`${base}/sitemap-pages.xml`, { headers: UA });
    if (!res.ok) res = await fetch(`${base}/sitemap.xml`, { headers: UA });
    if (res.ok) {
      const xml = await res.text();
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        try {
          if (/\.xml$/i.test(m[1])) continue;
          const path = new URL(m[1]).pathname.replace(/\/+$/, "") || "/";
          const parts = path.split("/").filter(Boolean);
          if (parts.length === 1 || (parts.length === 2 && parts[1] === "areas")) paths.add(path);
          else if (parts.length === 2) second.push(path);
          else if (parts.length === 3 && /^(guides|buildings)$/.test(parts[1])) second.push(path); // sitemap-more-v1: guide and building pages too
        } catch {}
      }
    } else console.log(`cache warm: no sitemap for ${base} (${res.status})`);
  } catch (e) { console.log(`cache warm: sitemap failed for ${base}`, String(e)); }
  // city pages first, then the main type pages (homes/condos/townhomes...), then the rest of the type + area pages
  const core = /\/(homes|condos|townhomes|houses|mobile-homes|land|lots-land|market-intelligence|guides|buildings|areas)$/; // warm-parallel-v1: guides, buildings, land too
  second.sort((a, b) => Number(!core.test(a)) - Number(!core.test(b)));
  for (const p of second) paths.add(p);
  return [...paths].slice(0, MAX_PAGES);
}

export const handler = async (event: any) => {
  // save-warm-v1: ?host=<domain>[&prefix=/city] warms one site after an admin save; no params = every domain (deploys)
  const q = event?.queryStringParameters || {};
  const want = String(q.host || "").toLowerCase();
  const hosts = want ? HOSTS.filter((h) => h === "https://" + want) : HOSTS;
  const prefix = /^\/[a-z0-9-]+$/.test(String(q.prefix || "")) ? String(q.prefix) : "";
  if (want && !q.deploy) await new Promise((r) => setTimeout(r, 5000)); // let the purge reach the CDN first (admin saves only)
  const started = Date.now();
  const summary: string[] = [];
  for (const base of hosts) {
    const t0 = Date.now();
    const paths = (await pathsFromSitemap(base)).filter((p) => !prefix || p === prefix || p.startsWith(prefix + "/"));
    const bad: string[] = [];
    for (let i = 0; i < paths.length; i += CONCURRENCY) {
      const batch = paths.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(batch.map(async (path) => {
        const t = Date.now();
        const res = await fetch(base + path, { headers: UA });
        await res.arrayBuffer();
        return { ok: res.status === 200, line: `${res.status} ${Date.now() - t}ms ${path}` };
      }));
      for (const r of results) {
        if (r.status === "rejected") bad.push(`ERR ${String(r.reason)}`);
        else if (!r.value.ok) bad.push(r.value.line);
      }
    }
    summary.push(`${base}: ${paths.length} pages in ${Math.round((Date.now() - t0) / 1000)}s, ${bad.length} not 200`);
    if (bad.length) console.log(`cache warm ${base} problems:\n` + bad.slice(0, 20).join("\n"));
  }
  console.log(`cache warm done in ${Math.round((Date.now() - started) / 1000)}s\n` + summary.join("\n"));
  return { statusCode: 200 };
};