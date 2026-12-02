import type { APIRoute } from "astro";
import { getAdminUser } from "../../../lib/guideAccess";
export const prerender = false;

// map-tile-v1: same-origin proxy for a vertical Google static map, so the video canvas can draw it without tainting.
export const GET: APIRoute = async ({ url, cookies }) => {
  if (!(await getAdminUser(cookies))) return new Response("Not signed in", { status: 401 });
  const lat = Number(url.searchParams.get("lat")), lng = Number(url.searchParams.get("lng"));
  const zoom = Math.max(9, Math.min(17, Math.round(Number(url.searchParams.get("zoom")) || 14)));
  const color = /^[0-9a-f]{6}$/i.test(String(url.searchParams.get("color") || "")) ? String(url.searchParams.get("color")) : "2f4a68";
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return new Response("Bad location", { status: 400 });
  const key = import.meta.env.GOOGLE_MAPS_API_KEY || import.meta.env.PUBLIC_GOOGLE_MAPS_API_KEY || "";
  if (!key) return new Response("No maps key", { status: 500 });
  const p = new URLSearchParams({ center: `${lat},${lng}`, zoom: String(zoom), size: "540x960", scale: "2", maptype: "roadmap", key });
  p.append("markers", `color:0x${color}|${lat},${lng}`);
  for (const s of ["feature:poi|visibility:off", "feature:transit|visibility:off", "feature:poi.park|visibility:on", "feature:water|color:0xa9d3e6", "feature:landscape|color:0xf2efe9", "feature:road|element:geometry|color:0xffffff", "feature:road.highway|element:geometry|color:0xf6d98c"]) p.append("style", s);
  const r = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${p}`);
  if (!r.ok) return new Response(`Map error ${r.status}`, { status: 502 });
  return new Response(await r.arrayBuffer(), { headers: { "content-type": r.headers.get("content-type") || "image/png", "cache-control": "private, max-age=86400" } });
};
