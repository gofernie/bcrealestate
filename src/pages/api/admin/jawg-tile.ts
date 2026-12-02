import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
export const prerender = false;

// map-tile-v2: same-origin proxy for the bc.realestate custom Jawg style, so the video canvas can draw tiles and still record.
const STYLE = "8dcad843-ebe7-4a16-8db9-b11d0562bb6d";
export const GET: APIRoute = async ({ url, cookies }) => {
  if (!(await getAdminUser(cookies))) return new Response("Not signed in", { status: 401 });
  const z = Number(url.searchParams.get("z")), x = Number(url.searchParams.get("x")), y = Number(url.searchParams.get("y"));
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 20 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return new Response("Bad tile", { status: 400 });
  const token = import.meta.env.PUBLIC_JAWG_ACCESS_TOKEN || "";
  if (!token) return new Response("No Jawg token", { status: 500 });
  const u = `https://tile.jawg.io/${STYLE}/${z}/${x}/${y}.png?access-token=${encodeURIComponent(token)}`;
  let r: Response | null = null;
  for (let i = 0; i < 2 && !r; i++) { try { r = await fetch(u, { headers: { referer: "https://bc.realestate/" } }); } catch { r = null; } }
  if (!r || !r.ok) return new Response(`Tile error ${r ? r.status : "network"}`, { status: 502 });
  return new Response(await r.arrayBuffer(), { headers: { "content-type": "image/png", "cache-control": "private, max-age=604800" } });
};
