// ski-cam-v1: Fernie Alpine Resort cam stills served from our domain.
// The resort's camera server is slow and often drops connections mid-image, so we fetch it server-side,
// keep the last complete image, and let the CDN serve that copy for 2 minutes (and stale for up to a day if the resort is down).
import type { APIRoute } from "astro";
export const prerender = false;

const ALLOWED = new Set(["fecam6", "fecam1", "fecam8", "fecam11", "fecam7", "fecam2"]);
const last = new Map<string, { at: number; body: ArrayBuffer }>();

export const GET: APIRoute = async ({ url }) => {
  const id = String(url.searchParams.get("id") || "");
  if (!ALLOWED.has(id)) return new Response("Not found", { status: 404 });
  const cached = last.get(id);
  const fresh = cached && Date.now() - cached.at < 100 * 1000;
  let body = fresh ? cached!.body : null;
  if (!body) {
    try {
      const ac = new AbortController();
      const to = setTimeout(() => ac.abort(), 20000);
      const r = await fetch(`https://secure.skircr.com/cams/${id}/image.jpg?t=${Date.now()}`, { signal: ac.signal, headers: { "User-Agent": "fernie.homes ski page", Referer: "https://skifernie.com/" } });
      const buf = r.ok ? await r.arrayBuffer() : null;
      clearTimeout(to);
      // only keep a whole JPEG (starts FFD8, ends FFD9) so a dropped transfer never replaces a good image
      const u = buf ? new Uint8Array(buf) : null;
      if (u && u.length > 5000 && u[0] === 0xff && u[1] === 0xd8 && u[u.length - 2] === 0xff && u[u.length - 1] === 0xd9) {
        last.set(id, { at: Date.now(), body: buf! });
        body = buf;
      }
    } catch (e) {
      console.error("ski-cam fetch failed", id, String(e));
    }
  }
  if (!body && cached) body = cached.body; // resort down: keep showing the last good shot
  if (!body) return new Response("Camera offline", { status: 503, headers: { "Cache-Control": "no-store", "Netlify-CDN-Cache-Control": "public, s-maxage=60", "Netlify-Vary": "query=id" } });
  return new Response(body, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=60",
      "Netlify-CDN-Cache-Control": "public, durable, s-maxage=120, stale-while-revalidate=86400",
      "Netlify-Vary": "query=id", // one cached copy per camera (the ?t= buster only refreshes the browser)
      "X-Robots-Tag": "noindex",
    },
  });
};
