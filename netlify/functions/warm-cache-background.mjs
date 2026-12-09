// warm-cache-v1: after a deploy, fetch every page in each domain's sitemap so visitors get cached pages
import { createHash } from "node:crypto";
const DOMAINS = ["bc.realestate", "parksville.homes", "chriscrump.com", "fernie.homes", "nanaimomobiles.com"];
const UA = "locus-warm/1.0";
const PARALLEL = 6;
export default async (req) => {
  const key = createHash("sha256").update("warm:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest("hex");
  if (req.headers.get("x-warm-key") !== key) { console.log("warm: bad key"); return new Response("no", { status: 403 }); }
  const t0 = Date.now();
  const urls = new Set();
  for (const d of DOMAINS) {
    try {
      const x = await (await fetch(`https://${d}/sitemap-pages.xml`, { headers: { "user-agent": UA } })).text();
      let n = 0; for (const m of x.matchAll(/<loc>([^<]+)<\/loc>/g)) { urls.add(m[1].trim()); n++; }
      console.log("warm: sitemap", d, n);
    } catch (e) { console.log("warm: sitemap failed", d, String(e)); }
  }
  const list = [...urls]; let i = 0; const codes = {}; const slow = [];
  const worker = async () => {
    while (i < list.length) {
      const u = list[i++]; const t = Date.now();
      try { const r = await fetch(u, { headers: { "user-agent": UA } }); await r.arrayBuffer(); codes[r.status] = (codes[r.status] || 0) + 1; }
      catch { codes.err = (codes.err || 0) + 1; }
      const ms = Date.now() - t; if (ms > 4000) slow.push(`${u} ${ms}ms`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log("warm done", list.length, "urls in", Math.round((Date.now() - t0) / 1000), "s", JSON.stringify(codes));
  if (slow.length) console.log("warm slow:", slow.slice(0, 15).join(" | "));
  return new Response("ok");
};