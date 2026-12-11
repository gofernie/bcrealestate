// room-map-v1: GET /api/room-map?mls=10405048 -> an SVG of every room drawn to its size, by floor.
// Used by the modal's Rooms tab (when there's no real floor plan) and linked by the chat assistant.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { buildListingDetails } from "../../lib/listingDetails";
import { roomMapSvg } from "../../lib/roomMap";

export const prerender = false;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();

export const GET: APIRoute = async ({ url }) => {
  const mls = String(url.searchParams.get("mls") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20);
  const notFound = (msg: string) => new Response(msg, { status: 404, headers: { "content-type": "text/plain" } });
  if (!mls) return notFound("Missing listing number.");
  const sb = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: listing } = await sb.from("listing_rows").select("*").eq("mls_number", mls).limit(1).maybeSingle();
  if (!listing) return notFound("Listing not found.");
  const { data: rooms } = await sb.from("listing_rooms").select("*").in("listing_id", [mls, String(listing.id || "")].filter(Boolean));
  const d = buildListingDetails(listing, rooms || []);
  const address = String(listing.address || "").split(",")[0].replace(/\b[A-Z][A-Z'-]+\b/g, (w: string) => w.charAt(0) + w.slice(1).toLowerCase());
  const svg = roomMapSvg(d.roomLevels.map((l) => ({ level: l.level, rooms: l.rooms.map((r) => ({ name: r.name, size: r.size })) })), address ? `Room sizes: ${address}` : "Room sizes");
  if (!svg) return notFound("No room measurements for this listing.");
  return new Response(svg, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=3600, s-maxage=86400" } });
};
