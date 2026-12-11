import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { buildListingDetails } from "../../lib/listingDetails";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const listingId = String(url.searchParams.get("id") || "").trim();
  const listingMls = String(
    url.searchParams.get("mls") || ""
  ).trim();

  const candidateListingIds = Array.from(
    new Set(
      [listingId, listingMls].filter(Boolean)
    )
  );

  if (!listingId) {
    return new Response(
      JSON.stringify({
        error: "Missing listing id",
        images: [],
        floorplans: [],
        rooms: [],
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const supabase = createClient(
    import.meta.env.PUBLIC_SUPABASE_URL,
    import.meta.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const listingResult =
    await supabase
      .from("listing_rows")
      .select("*")
      .or(
        `id.eq.${listingId},mls_number.eq.${listingId}`
      )
      .eq("status", "A")
      .limit(1)
      .maybeSingle();

  // realtorca-link-v1: the VIREB copy of a listing often has no REALTOR.ca link (it comes with the DDF copy).
  // If it's missing, ask Repliers for this MLS® across boards, take details.moreInformationLink, and save it.
  if (listingResult.data && !listingResult.data.realtor_ca_url && listingResult.data.mls_number) {
    try {
      const key = String(import.meta.env.REPLIERS_API_KEY || "");
      const base = String(import.meta.env.REPLIERS_BASE_URL || "https://api.repliers.io");
      if (key) {
        const ctl = new AbortController(); const tmr = setTimeout(() => ctl.abort(), 2500);
        const r = await fetch(`${base}/listings?boardId=86&mlsNumber=${encodeURIComponent(String(listingResult.data.mls_number))}&fields=mlsNumber,boardId,details.moreInformationLink&listings=true`, { headers: { "REPLIERS-API-KEY": key }, signal: ctl.signal }).finally(() => clearTimeout(tmr));
        if (r.ok) {
          const j: any = await r.json();
          const link = (j?.listings || []).map((l: any) => String(l?.details?.moreInformationLink || "").trim()).find((v: string) => /realtor\.ca\/real-estate\//i.test(v));
          if (link) {
            const full = /^https?:\/\//i.test(link) ? link.replace(/^http:/i, "https:") : `https://${link.replace(/^\/+/, "")}`;
            (listingResult.data as any).realtor_ca_url = full;
            await supabase.from("listing_rows").update({ realtor_ca_url: full }).eq("mls_number", String(listingResult.data.mls_number));
          }
        }
      }
    } catch (e) { console.warn("realtor.ca link lookup failed", (e as any)?.message || e); }
  }

  // listing_floorplans.listing_id stores listing_rows.id, not MLS number.
  // Passing an MLS into this UUID lookup can make the whole query fail.
  const canonicalListingId = String(
    listingResult.data?.id || ""
  ).trim();

  const detailListingIds = canonicalListingId
    ? [canonicalListingId]
    : [];
  // listing_rooms.listing_id stores the MLS number, so match on MLS too.
  const roomListingIds = [...new Set([canonicalListingId, String(listingResult.data?.mls_number || ''), ...candidateListingIds].filter(Boolean))];
  const [floorplanResult, roomResult] =
    await Promise.all([
      supabase
        .from("listing_floorplans")
        .select("listing_id,image_url")
        .in("listing_id", detailListingIds),

      supabase
        .from("listing_rooms")
        .select("*")
        .in("listing_id", roomListingIds),
    ]);

  if (floorplanResult.error) {
    console.error(
      "listing-detail floorplan query failed:",
      floorplanResult.error
    );
  }

  if (roomResult.error) {
    console.error(
      "listing-detail room query failed:",
      roomResult.error
    );
  }

  const floorplans = (floorplanResult.data || [])
    .map((row) => row.image_url)
    .filter(Boolean);

  return new Response(
    JSON.stringify({
      listing: listingResult.data || null,
      images: Array.isArray(listingResult.data?.images)
        ? listingResult.data.images
        : [],
      floorplans,
      // listing-details-v1: facts, features, rooms by floor, tax/strata for the modal's tabs
      details: listingResult.data ? buildListingDetails(listingResult.data, roomResult.data || []) : null,
      rooms: (roomResult.data || []).map((room) => ({
        ...room,
        label:
          room.label ||
          room.room_label ||
          room.room_type ||
          "Room",
      })),
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, max-age=300",
      },
    }
  );
};
