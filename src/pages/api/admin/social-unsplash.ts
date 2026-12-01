import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const key = () =>
  import.meta.env.UNSPLASH_ACCESS_KEY || import.meta.env.UNSPLASH_KEY || import.meta.env.UNSPLASH_CLIENT_ID || import.meta.env.PUBLIC_UNSPLASH_ACCESS_KEY ||
  process.env.UNSPLASH_ACCESS_KEY || process.env.UNSPLASH_KEY || process.env.UNSPLASH_CLIENT_ID || process.env.PUBLIC_UNSPLASH_ACCESS_KEY || "";

export const GET: APIRoute = async ({ url, cookies }) => {
  if (!(await getAdminUser(cookies))) return json({ error: "Not signed in" }, 401);
  const k = key();
  if (!k) return json({ error: "No Unsplash key found in .env" }, 500);
  const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
  if (!query) return json({ results: [] });
  const r = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=30&content_filter=high${["landscape", "portrait", "squarish"].includes(String(url.searchParams.get("o"))) ? `&orientation=${url.searchParams.get("o")}` : ""}&page=${Math.max(1, Math.min(50, Number(url.searchParams.get("page")) || 1))}`, {
    headers: { Authorization: `Client-ID ${k}`, "Accept-Version": "v1" },
  });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: `Unsplash error ${r.status}` }, 502);
  const results = (d.results || []).filter((p: any) => p.urls?.raw).map((p: any) => ({
    id: p.id,
    thumb: p.urls.thumb || p.urls.small,
    full: `${p.urls.raw}&w=1200&h=1200&fit=crop&q=80`,
    raw: p.urls.raw,
    name: p.user?.name || "Unsplash",
    profile: p.user?.links?.html || "https://unsplash.com",
    download: p.links?.download_location || "",
  }));
  return json({ results, totalPages: d.total_pages || 1 });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!(await getAdminUser(cookies))) return json({ error: "Not signed in" }, 401);
  let body: any = {};
  try { body = await request.json(); } catch {}
  const dl = String(body.download || "");
  if (!dl.startsWith("https://api.unsplash.com/")) return json({ ok: false }, 400);
  await fetch(dl, { headers: { Authorization: `Client-ID ${key()}` } }).catch(() => {});
  return json({ ok: true });
};