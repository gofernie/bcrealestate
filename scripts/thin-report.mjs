// thin-report-v1: crawl a site's sitemap and score every page for thin / templated content.
// Usage: node scripts/thin-report.mjs https://bc.realestate
// Writes thin-report.csv (one row per page, thinnest first) and thin-summary.txt (by page type) next to this script.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = String(process.argv[2] || "https://bc.realestate").replace(/\/+$/, "");
const UA = "Mozilla/5.0 (compatible; LocusThinReport/1.0)";
const WORKERS = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "manual" });
      return { status: r.status, text: r.status === 200 ? await r.text() : "", loc: r.headers.get("location") || "" };
    } catch {
      await sleep(1500 * (i + 1));
    }
  }
  return { status: 0, text: "", loc: "" };
}

async function sitemapUrls(u, seen = new Set()) {
  if (seen.has(u)) return [];
  seen.add(u);
  const { text } = await get(u);
  const locs = [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  if (/<sitemapindex/i.test(text)) {
    let out = [];
    for (const l of locs) out = out.concat(await sitemapUrls(l, seen));
    return out;
  }
  return locs;
}

const decode = (s) =>
  s.replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&middot;|&#183;/g, "·").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

function parse(html) {
  const robots = (html.match(/<meta\s+name="robots"\s+content="([^"]*)"/i) || [])[1] || "";
  const canonical = (html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i) || [])[1] || "";
  const title = decode(((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "").trim());
  let h = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<template[\s\S]*?<\/template>/gi, " ");
  const cards = (h.match(/<article\b[^>]*class="[^"]*\bcard\b/gi) || []).length;
  h = h.replace(/<article\b[^>]*class="[^"]*\bcard\b[\s\S]*?<\/article>/gi, " ");
  h = h.replace(/<(nav|header|footer|aside|dialog)\b[\s\S]*?<\/\1>/gi, " ");
  h = h.replace(/<\/?(p|div|section|li|h[1-6]|br|tr|td|th|ul|ol|table|article|main|figcaption|blockquote|summary|details|button|a|span|label|small|b|strong|em)\b[^>]*>/gi, (t) => (/^<\/?(span|a|b|strong|em|small|label)\b/i.test(t) ? " " : "\n"));
  h = decode(h.replace(/<[^>]+>/g, " "));
  const chunks = h
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.split(" ").length >= 3);
  const words = chunks.reduce((n, s) => n + s.split(" ").length, 0);
  return { robots, canonical, title, cards, chunks, words };
}

function patternOf(u) {
  const segs = new URL(u).pathname.split("/").filter(Boolean);
  if (!segs.length) return "/";
  if (segs.length === 1) return "/{city}";
  if (segs[1] === "listing") return "/{city}/listing/*";
  if (segs.length === 2) return `/{city}/${/^[a-z-]+$/.test(segs[1]) && ["areas", "market-intelligence", "buildings", "guides", "collections", "ski-conditions", "homes"].includes(segs[1]) ? segs[1] : "{page}"}`;
  return `/{city}/${segs[1]}/*`;
}

const cityTokens = (u) =>
  new Set(new URL(u).pathname.split("/").filter(Boolean).flatMap((s) => s.split("-")).filter((t) => t.length > 2 && !/^\d+$/.test(t)));
const norm = (s, toks) =>
  s.toLowerCase().replace(/[0-9][0-9,.]*/g, "#").split(/\s+/).map((w) => (toks.has(w.replace(/[^a-z]/g, "")) ? "{x}" : w)).join(" ");

const all = await sitemapUrls(base + "/sitemap.xml");
const urls = [...new Set(all)];
const listingUrls = urls.filter((u) => /\/listing\//.test(u));
const pages = urls.filter((u) => !/\/listing\//.test(u));
console.log(`Sitemap: ${urls.length} URLs (${listingUrls.length} listing pages skipped, ${pages.length} pages to check)`);

const rows = [];
let next = 0, done = 0;
async function worker() {
  while (next < pages.length) {
    const u = pages[next++];
    const r = await get(u);
    const p = r.status === 200 ? parse(r.text) : { robots: "", canonical: "", title: "", cards: 0, chunks: [], words: 0 };
    rows.push({ url: u, status: r.status, loc: r.loc, ...p, pattern: patternOf(u), toks: cityTokens(u) });
    if (++done % 50 === 0) console.log(`  ${done}/${pages.length}`);
    await sleep(250);
  }
}
await Promise.all(Array.from({ length: WORKERS }, worker));

// sentences that repeat across many pages (with the city/area name swapped out) are template text
const freq = new Map();
for (const r of rows) {
  const seen = new Set(r.chunks.map((s) => norm(s, r.toks)));
  for (const s of seen) freq.set(s, (freq.get(s) || 0) + 1);
}
const limit = Math.max(4, Math.round(rows.length * 0.03));
for (const r of rows) {
  let uniq = 0;
  for (const s of r.chunks) if ((freq.get(norm(s, r.toks)) || 0) < limit) uniq += s.split(" ").length;
  r.unique = uniq;
  r.templateShare = r.words ? Math.round((1 - uniq / r.words) * 100) : 100;
  r.noindex = /noindex/i.test(r.robots);
  r.canonicalElsewhere = !!r.canonical && r.canonical.replace(/\/+$/, "") !== r.url.replace(/\/+$/, "");
  r.verdict =
    r.status !== 200 ? `status ${r.status}` :
    r.noindex ? "already noindex" :
    r.canonicalElsewhere ? "canonical points elsewhere" :
    r.unique < 150 ? "THIN" :
    r.unique < 400 ? "weak" : "ok";
}

rows.sort((a, b) => a.unique - b.unique);
const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const csv = ["verdict,unique_words,total_words,template_pct,listing_cards,pattern,status,robots,canonical,title,url"]
  .concat(rows.map((r) => [r.verdict, r.unique, r.words, r.templateShare, r.cards, r.pattern, r.status, r.robots, r.canonical, r.title, r.url].map(esc).join(",")))
  .join("\n");
fs.writeFileSync(path.join(here, "thin-report.csv"), csv);

const groups = new Map();
for (const r of rows) {
  if (!groups.has(r.pattern)) groups.set(r.pattern, []);
  groups.get(r.pattern).push(r);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const lines = [`Thin-content report for ${base} (${new Date().toISOString().slice(0, 10)})`, `Pages checked: ${rows.length}   Listing pages in sitemap (skipped): ${listingUrls.length}`, ""];
const counts = rows.reduce((m, r) => ((m[r.verdict] = (m[r.verdict] || 0) + 1), m), {});
lines.push("Verdicts: " + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(" | "), "");
lines.push("By page type (pattern | pages | median unique words | median listing cards | THIN | weak):");
for (const [k, a] of [...groups.entries()].sort((x, y) => y[1].length - x[1].length)) {
  lines.push(`${k.padEnd(34)} ${String(a.length).padStart(5)} ${String(med(a.map((r) => r.unique))).padStart(8)} ${String(med(a.map((r) => r.cards))).padStart(8)} ${String(a.filter((r) => r.verdict === "THIN").length).padStart(6)} ${String(a.filter((r) => r.verdict === "weak").length).padStart(6)}`);
}
lines.push("", "Most repeated template sentences (pages using them):");
for (const [s, n] of [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) lines.push(`${String(n).padStart(5)}  ${s.slice(0, 110)}`);
fs.writeFileSync(path.join(here, "thin-summary.txt"), lines.join("\n"));
console.log("\n" + lines.join("\n"));
console.log(`\nWrote scripts/thin-report.csv and scripts/thin-summary.txt`);
