import { createClient } from "@supabase/supabase-js";
import { rebuildListingRows } from "../../scripts/rebuild-listing-rows";
import { applyDdfPhotoOrder } from "./ddfPhotoOrder";
import { addWaterfrontField } from "../waterfrontKind";
import { addParkingField } from "../parkingField";
import { dropNationalRepeats, GULF_ISLANDS_FETCH_CITIES } from "../gulfIslands";

const PAGE_SIZE = 50;
const RUN_LOCK_MINUTES = 45;
const REPLIER_RETRY_DELAYS = [0, 5000, 15000];

const sleep = (milliseconds: number) =>
  new Promise((resolve) =>
    setTimeout(resolve, milliseconds)
  );

async function fetchRepliersWithRetry(
  url: string,
  apiKey: string,
  context: {
    city: string;
    page: number;
  }
) {
  let lastError: Error | null = null;

  for (
    let attempt = 0;
    attempt < REPLIER_RETRY_DELAYS.length;
    attempt += 1
  ) {
    const delay = REPLIER_RETRY_DELAYS[attempt];

    if (delay > 0) {
      console.warn(
        `Retrying Repliers request for ${context.city}, page ${context.page}, attempt ${attempt + 1} after ${delay}ms`
      );

      await sleep(delay);
    }

    try {
      const response = await fetch(url, {
        headers: {
          "REPLIERS-API-KEY": apiKey,
          "Content-Type": "application/json"
        }
      });

      console.log("REPLIERS RESPONSE:", {
        city: context.city,
        page: context.page,
        attempt: attempt + 1,
        status: response.status
      });

      if (response.ok) {
        return response;
      }

      const responseText = await response.text();

      const error = new Error(
        `Repliers error ${response.status} for ${context.city}, page ${context.page}: ${responseText.slice(
          0,
          1000
        )}`
      );

      lastError = error;

      const retryable =
        response.status === 429 ||
        response.status === 500 ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;

      if (!retryable) {
        throw error;
      }
    } catch (error) {
      lastError =
        error instanceof Error
          ? error
          : new Error("Unknown Repliers request error");

      if (
        attempt ===
        REPLIER_RETRY_DELAYS.length - 1
      ) {
        throw lastError;
      }
    }
  }

  throw (
    lastError ||
    new Error("Repliers request failed")
  );
}
export type RefreshListingMarketOptions = {
  city: string;
  boardId?: string;
  trigger?: string;

  env: {
    PUBLIC_SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    REPLIERS_API_KEY?: string;
    REPLIERS_BASE_URL?: string;
  };
};

export type RefreshListingMarketResult = {
  ok: true;
  mode: "direct_rebuild";
  runId: string;
  city: string;
  searchKey: string;
  citiesFetched: string[];
  pagesFetched: number;
  recordsReceived: number;
  totalFetched: number;
  rowsRebuilt: number;
  rebuild: any;
  message: string;
};

type RefreshStats = {
  pagesFetched: number;
  recordsReceived: number;
  uniqueRecords: number;
};

const clean = (value: unknown) =>
  String(value || "").trim();

const cleanKey = (value: unknown) =>
  clean(value).toLowerCase();

function getListingId(listing: any) {
  return clean(
    listing?.mlsNumber ||
      listing?.id ||
      listing?.ml_num ||
      listing?.listingId ||
      listing?.mls_number
  );
}

const OCEANSIDE_FETCH_CITIES = [
  "Parksville",
  "Errington",
  "Coombs",
  "Hilliers",
  "Nanoose Bay",
  "Qualicum Beach",
  "Qualicum North",
  "French Creek",
  "Fairwinds",
  "Little Qualicum River Village",
  "Bowser/Deep Bay"
];

const COMOX_VALLEY_FETCH_CITIES = [
  "Comox",
  "Courtenay",
  "Cumberland",
  "Black Creek",
  "Merville",
  "Union Bay",
  "Fanny Bay",
  "Royston",
  "Denman Island",
];
const COLUMBIA_VALLEY_FETCH_CITIES = ["Invermere", "Windermere", "Radium Hot Springs", "Panorama"];
// towns-within-v1: part of the city for listings only, so the city's sold counts and index stay as they are
const LISTING_EXTRA_TOWNS: Record<string, string[]> = { nanaimo: ["Protection Island"] };
export const CITY_FETCH_GROUPS: Record<string, string[]> = {
  "gulf islands": GULF_ISLANDS_FETCH_CITIES,
  "gulf-islands": GULF_ISLANDS_FETCH_CITIES,
  "columbia valley": COLUMBIA_VALLEY_FETCH_CITIES,
  "columbia-valley": COLUMBIA_VALLEY_FETCH_CITIES,
  comox: COMOX_VALLEY_FETCH_CITIES,
  parksville: OCEANSIDE_FETCH_CITIES,

  "qualicum beach": OCEANSIDE_FETCH_CITIES,
  duncan: [
    "Duncan",
    "Chemainus",
    "Cowichan Bay",
    "Cowichan Station/Glenora",
    "Crofton",
    "Honeymoon Bay",
    "Ladysmith",
    "Lake Cowichan",
    "Saltair",
    "Youbou", "Shawnigan Lake", "Mill Bay", "Cobble Hill"
  ],

  colwood: [
    "Colwood"
  ]
};

export async function refreshListingMarket(
  options: RefreshListingMarketOptions
): Promise<RefreshListingMarketResult> {
  const rawCity = clean(options.city);
  const boardId = clean(options.boardId);
  const triggerSource = clean(
    options.trigger || "manual"
  );

  if (!rawCity) {
    throw new Error("Missing city");
  }

  const {
    PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    REPLIERS_API_KEY,
    REPLIERS_BASE_URL = "https://api.repliers.io"
  } = options.env;

  if (!PUBLIC_SUPABASE_URL) {
    throw new Error("Missing PUBLIC_SUPABASE_URL");
  }

  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  if (!REPLIERS_API_KEY) {
    throw new Error("Missing REPLIERS_API_KEY");
  }

  const supabase = createClient(
    PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY
  );

  const searchKey = cleanKey(rawCity);
  // Use a board restriction only when the caller explicitly requests one.
  // The forced Parksville board filter omitted valid active VIREB land
  // and residential listings returned by the unrestricted feed.
  const effectiveBoardId = boardId || "";

  const citiesToFetch =
    [...(CITY_FETCH_GROUPS[searchKey] || [rawCity]), ...(LISTING_EXTRA_TOWNS[searchKey] || [])];

  const cutoff = new Date(
    Date.now() - RUN_LOCK_MINUTES * 60 * 1000
  ).toISOString();

  const {
    data: activeRun,
    error: activeRunError
  } = await supabase
    .from("listing_refresh_runs")
    .select("id, city, status, started_at")
    .ilike("city", searchKey)
    .eq("status", "running")
    .gte("started_at", cutoff)
    .order("started_at", {
      ascending: false
    })
    .limit(1)
    .maybeSingle();

  if (activeRunError) {
    throw new Error(
      `Could not check active refresh runs: ${activeRunError.message}`
    );
  }

  if (activeRun) {
    const error = new Error(
      `A refresh for ${rawCity} is already running`
    ) as Error & {
      status?: number;
      details?: unknown;
    };

    error.status = 409;

    error.details = {
      skipped: true,
      activeRunStartedAt: activeRun.started_at
    };

    throw error;
  }

  const {
    data: runRow,
    error: createRunError
  } = await supabase
    .from("listing_refresh_runs")
    .insert({
      city: searchKey,
      status: "running",
      trigger_source:
        triggerSource || "manual",
      started_at: new Date().toISOString()
    })
    .select("id")
    .single();

  if (createRunError || !runRow) {
    throw new Error(
      `Could not create refresh run: ${
        createRunError?.message ||
        "Unknown error"
      }`
    );
  }

  const runId = String(runRow.id);

  const stats: RefreshStats = {
    pagesFetched: 0,
    recordsReceived: 0,
    uniqueRecords: 0
  };

  const updateMarketStatus = async (
    values: {
      last_refresh_status: string;
      last_error?: string | null;
      success?: boolean;
    }
  ) => {
    const now = new Date().toISOString();

    const update: Record<string, unknown> = {
      last_refresh_at: now,
      last_refresh_status:
        values.last_refresh_status,
      last_error:
        values.last_error || null,
      updated_at: now
    };

    if (values.success) {
      update.last_success_at = now;
    }

    const { error } = await supabase
      .from("listing_markets")
      .update(update)
      .ilike("city", searchKey);

    if (error) {
      console.error(
        "Could not update listing market status:",
        error
      );
    }
  };

  try {
    await updateMarketStatus({
      last_refresh_status: "running"
    });

    const allListings: any[] = [];
    const seen = new Set<string>();

    // bc-alberta-listing-boundary-v1
    // City names are ambiguous across Canadian boards, so validate
    // each listing's actual map coordinates before saving it.
    const isBcOrAlbertaListing = (listing: any) => {
      const lat = Number(
        listing?.map?.latitude ??
        listing?.map?.lat ??
        listing?.latitude ??
        listing?.lat
      );
      const lng = Number(
        listing?.map?.longitude ??
        listing?.map?.lng ??
        listing?.longitude ??
        listing?.lng
      );

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return false;
      }

      const inBritishColumbia =
        lat >= 48.0 && lat <= 60.1 &&
        lng >= -139.3 && lng <= -114.0;

      const inAlberta =
        lat >= 48.9 && lat <= 60.1 &&
        lng >= -120.1 && lng <= -109.2;

      return inBritishColumbia || inAlberta;
    };

    for (const fetchCity of citiesToFetch) {
      let page = 1;

      while (true) {
        const params = new URLSearchParams();

        params.set("city", fetchCity);
        params.set("pageNum", String(page));
        params.set(
          "resultsPerPage",
          String(PAGE_SIZE)
        );
        params.set(
          "include",
         "details,address,images,rooms,lot,map,office"
        );
        params.set("status", "A");

        if (effectiveBoardId) {
          params.set(
            "boardId",
            effectiveBoardId
          );
        }

        console.log(
          "REPLIERS QUERY:",
          params.toString()
        );

     const response = await fetchRepliersWithRetry(
  `${REPLIERS_BASE_URL}/listings?${params.toString()}`,
  REPLIERS_API_KEY,
  {
    city: fetchCity,
    page
  }
);

        const data = await response.json();

        const listings =
          data?.listings ||
          data?.results ||
          data ||
          [];

        if (!Array.isArray(listings)) {
          throw new Error(
            `Unexpected Repliers response for ${fetchCity}, page ${page}`
          );
        }

        if (listings.length === 0) {
          break;
        }

        stats.pagesFetched += 1;
        stats.recordsReceived +=
          listings.length;

        for (const listing of listings) {
          if (!isBcOrAlbertaListing(listing)) {
            console.warn(
              `Skipping non-BC/Alberta listing returned for ${fetchCity}: ${
                getListingId(listing) || "unknown listing"
              }`
            );
            continue;
          }

          const id = getListingId(listing);

          if (!id || seen.has(id)) {
            continue;
          }

          seen.add(id);

          allListings.push({
            ...listing,
            source_city: fetchCity
          });
        }

        if (listings.length < PAGE_SIZE) {
          break;
        }

        page += 1;

        if (page > 500) {
          throw new Error(
            `Pagination safety limit reached while fetching ${fetchCity}`
          );
        }
      }
    }

    if (searchKey.replace(/-/g, " ") === "gulf islands") {
      const kept = dropNationalRepeats(allListings);
      console.log(`Gulf Islands: dropped ${allListings.length - kept.length} national-feed repeats.`);
      allListings.splice(0, allListings.length, ...kept);
    }

    stats.uniqueRecords =
      allListings.length;

    if (allListings.length === 0) {
      throw new Error(
        `Repliers returned zero active listings for ${rawCity}. Existing listing_rows were not changed.`
      );
    }

    console.log(
      `Starting direct listing_rows rebuild for ${searchKey} with ${allListings.length} listings...`
    );

    // ddf-photo-order-v2: match realtor.ca's photos and order (see ddfPhotoOrder.ts). Never blocks the refresh.
    if (String(effectiveBoardId) !== "86" && allListings.length) {
      try {
        const photoStats = await applyDdfPhotoOrder({
          supabase, listings: allListings, cities: citiesToFetch, pageSize: PAGE_SIZE,
          fetchPage: async (city, page) => {
            const q = new URLSearchParams({ city, pageNum: String(page), resultsPerPage: String(PAGE_SIZE), status: "A", boardId: "86", fields: "mlsNumber,images" });
            const res = await fetchRepliersWithRetry(`${REPLIERS_BASE_URL}/listings?${q.toString()}`, REPLIERS_API_KEY, { city: `${city} (DDF photos)`, page });
            const j = await res.json();
            return Array.isArray(j?.listings) ? j.listings : [];
          },
        });
        console.log(`DDF photo order for ${searchKey}:`, photoStats);
      } catch (e) {
        console.warn(`DDF photo order skipped for ${searchKey}:`, e instanceof Error ? e.message : e);
      }
    }
    // waterfront-field-v1: which water each waterfront home is on, from the MLS checkbox. Never blocks the refresh.
    try {
      const waterStats = await addWaterfrontField(
        allListings,
        async (mls) => {
          const q = new URLSearchParams({ status: "A", resultsPerPage: "100", fields: "mlsNumber,boardId,raw.WaterfrontFeatures" });
          if (effectiveBoardId) q.set("boardId", String(effectiveBoardId));
          mls.forEach((m) => q.append("mlsNumber", m));
          const res = await fetchRepliersWithRetry(`${REPLIERS_BASE_URL}/listings?${q.toString()}`, REPLIERS_API_KEY, { city: `${searchKey} (waterfront)`, page: 1 });
          const j = await res.json();
          return Array.isArray(j?.listings) ? j.listings : [];
        },
        async (mls) => {
          const { data } = await supabase.from("listing_rows").select("mls_number, water:raw->details->>waterfrontType").in("mls_number", mls);
          return new Map((data || []).filter((r: any) => r.water).map((r: any) => [String(r.mls_number), String(r.water)] as [string, string]));
        },
      );
      console.log(`Waterfront field for ${searchKey}:`, waterStats);
    } catch (e) {
      console.warn(`Waterfront field skipped for ${searchKey}:`, e instanceof Error ? e.message : e);
    }
    // parking-field-v1: the MLS Parking box (underground, carport, RV). Never blocks the refresh.
    try {
      const parkingStats = await addParkingField(
        allListings,
        async (mls) => {
          const q = new URLSearchParams({ status: "A", resultsPerPage: "100", fields: "mlsNumber,raw.ParkingFeatures" });
          if (effectiveBoardId) q.set("boardId", String(effectiveBoardId));
          mls.forEach((m) => q.append("mlsNumber", m));
          const res = await fetchRepliersWithRetry(`${REPLIERS_BASE_URL}/listings?${q.toString()}`, REPLIERS_API_KEY, { city: `${searchKey} (parking)`, page: 1 });
          const j = await res.json();
          return Array.isArray(j?.listings) ? j.listings : [];
        },
        async (mls) => {
          const { data } = await supabase.from("listing_rows").select("mls_number, parking:raw->details->>parkingFeatures").in("mls_number", mls);
          return new Map((data || []).filter((r: any) => r.parking).map((r: any) => [String(r.mls_number), String(r.parking)] as [string, string]));
        },
      );
      console.log(`Parking field for ${searchKey}:`, parkingStats);
    } catch (e) {
      console.warn(`Parking field skipped for ${searchKey}:`, e instanceof Error ? e.message : e);
    }
    const rebuildResult =
      await rebuildListingRows({ city: searchKey, listings: allListings, extraCleanupCities: citiesToFetch } as any);

    if (!rebuildResult?.ok) {
      throw new Error(
        `listing_rows rebuild did not return a successful result for ${searchKey}`
      );
    }

    console.log(
      `Completed listing_rows rebuild for ${searchKey}.`
    );

        console.log(
      `Saving room matrix data for ${searchKey}...`
    );
    /* raw-details-v1: keep the MLS details / condo / lot sections so features can be derived later */
    {
      const rawRows = allListings
        .map((l: any) => ({ id: String(l?.mlsNumber || l?.id || ""), raw: { details: l?.details ?? null, condominium: l?.condominium ?? null, lot: l?.lot ?? null, taxes: l?.taxes ?? null /* listing-tax-v1 */, agents: Array.isArray(l?.agents) ? l.agents : null } }))
        .filter((r: any) => r.id);
      let next = 0, failed = 0;
      const worker = async () => {
        while (next < rawRows.length) {
          const r = rawRows[next++];
          const { error } = await supabase.from("listing_rows").update({ raw: r.raw }).eq("id", r.id);
          if (error) failed++;
        }
      };
      await Promise.all(Array.from({ length: 10 }, worker));
      console.log(`Saved MLS details for ${rawRows.length - failed} listings${failed ? ` (${failed} failed)` : ""}.`);
    }

    const listingIds = allListings
      .map((listing) =>
        String(
          listing?.mlsNumber ||
          listing?.id ||
          ""
        )
      )
      .filter(Boolean);

    for (let i = 0; i < listingIds.length; i += 200) {
      const chunk = listingIds.slice(i, i + 200);

      const { error: deleteRoomsError } =
        await supabase
          .from("listing_rooms")
          .delete()
          .in("listing_id", chunk);

      if (deleteRoomsError) {
        throw new Error(
          `Could not clear old room data: ${deleteRoomsError.message}`
        );
      }
    }

    const roomRows = allListings.flatMap(
      (listing: any) => {
        const listingId = String(
          listing?.mlsNumber ||
          listing?.id ||
          ""
        );

        if (
          !listingId ||
          !Array.isArray(listing?.rooms)
        ) {
          return [];
        }

        return listing.rooms
          .filter(
            (room: any) =>
              room &&
              room.description
          )
          .map((room: any) => ({
            listing_id: listingId,
            room_label: String(room.description || "").trim(),
            room_type: String(room.description || "").trim().toLowerCase(),
            level: room.level ? String(room.level).trim() : null,
            length: room.length && /\d/.test(String(room.length)) ? String(room.length).trim() : null,
            width: room.width && /\d/.test(String(room.width)) ? String(room.width).trim() : null,
            features: room.features ? String(room.features) : null,
            features2: room.features2 ? String(room.features2) : null,
            features3: room.features3 ? String(room.features3) : null,
          }));
      }
    );

    if (roomRows.length > 0) {
      for (
        let i = 0;
        i < roomRows.length;
        i += 500
      ) {
        const chunk = roomRows.slice(i, i + 500);

        const { error: roomInsertError } =
          await supabase
            .from("listing_rooms")
            .insert(chunk);

        if (roomInsertError) {
          throw new Error(
            `Could not save room data: ${roomInsertError.message}`
          );
        }
      }
    }

    console.log(
      `Saved ${roomRows.length} room records for ${searchKey}.`
    );
    const primaryOnMainIds = [
      ...new Set(
        roomRows
          .filter((room: any) =>
            (
              room.room_label === "Primary Bedroom" ||
              room.room_label === "Bedroom - Primary"
            ) &&
            (
              room.level === "Main" ||
              room.level === "Main level"
            )
          )
          .map((room: any) =>
            String(room.listing_id)
          )
      )
    ];

    const { error: clearPrimaryError } =
      await supabase
        .from("listing_rows")
        .update({
          primary_on_main: false
        })
        .eq(
          "normalized_city",
          searchKey
        );

    if (clearPrimaryError) {
      throw new Error(
        `Could not reset primary_on_main: ${clearPrimaryError.message}`
      );
    }

    for (
      let i = 0;
      i < primaryOnMainIds.length;
      i += 200
    ) {
      const chunk =
        primaryOnMainIds.slice(
          i,
          i + 200
        );

      const { error: primaryUpdateError } =
        await supabase
          .from("listing_rows")
          .update({
            primary_on_main: true
          })
          .in("id", chunk);

      if (primaryUpdateError) {
        throw new Error(
          `Could not set primary_on_main: ${primaryUpdateError.message}`
        );
      }
    }

 console.log(
  `Marked ${primaryOnMainIds.length} listings as primary_on_main.`
);

/*
 * Mark listings where AT LEAST 3 bedrooms
 * occur on the same floor.
 */
const bedroomCountsByListing =
  new Map<
    string,
    Map<string, number>
  >();

for (const room of roomRows) {
  const roomLabel =
    String(
      room.room_label ||
      room.room_type ||
      ""
    )
      .trim()
      .toLowerCase();

  const level =
    String(
      room.level || ""
    )
      .trim()
      .toLowerCase();

  const listingId =
    String(
      room.listing_id || ""
    );

  const isBedroom =
    roomLabel.includes("bedroom");

  if (
    !listingId ||
    !level ||
    !isBedroom
  ) {
    continue;
  }

  if (
    !bedroomCountsByListing.has(
      listingId
    )
  ) {
    bedroomCountsByListing.set(
      listingId,
      new Map()
    );
  }

  const levelCounts =
    bedroomCountsByListing.get(
      listingId
    )!;

  levelCounts.set(
    level,
    (levelCounts.get(level) || 0) +
      1
  );
}

/* rancher-levels-v2: ignore outbuildings; lower/basement -> Rancher with basement, upstairs -> Traditional */
const IGNORE_LEVEL = /^(other|auxiliary building|additional accommodation|secondary dwelling unit)$/;
const levelFlags = new Map<string, { lower: boolean; upper: boolean }>();
for (const room of roomRows) {
  const lid = String(room.listing_id || "");
  const lvl = String(room.level || "").trim().toLowerCase();
  if (!lid || !lvl || IGNORE_LEVEL.test(lvl)) continue;
  const f = levelFlags.get(lid) || { lower: false, upper: false };
  if (/^(lower|basement)/.test(lvl)) f.lower = true;
  if (/^(second|third|upper)/.test(lvl)) f.upper = true;
  levelFlags.set(lid, f);
}
const upperIds = [...levelFlags.entries()].filter(([, f]) => f.upper).map(([id]) => id);
const lowerIds = [...levelFlags.entries()].filter(([, f]) => f.lower && !f.upper).map(([id]) => id);
for (const [ids, style] of [[upperIds, "Traditional"], [lowerIds, "Rancher with basement"]] as [string[], string][]) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error: rancherFixError } = await supabase.from("listing_rows").update({ home_style: style }).in("id", ids.slice(i, i + 200)).eq("home_style", "Rancher");
    if (rancherFixError) console.warn(`Could not correct ranchers: ${rancherFixError.message}`);
  }
}
console.log(`Rancher check: ${lowerIds.length} with lower levels, ${upperIds.length} with upstairs.`);
/* room-features-v1: no stairs, garden suite, kitchen count (2+ kitchens also marks has_suite) */
const MAIN_LEVEL = /^(main|main level|ground|ground level)$/;
const OUT_LEVEL = /^(other|auxiliary building|additional accommodation|secondary dwelling unit)$/;
const GARDEN_LEVEL = /^(additional accommodation|secondary dwelling unit)$/;
const feat = new Map<string, { main: boolean; otherLiving: boolean; garden: boolean; kitchens: number }>();
for (const room of roomRows) {
  const lid = String(room.listing_id || ""); if (!lid) continue;
  const lvl = String(room.level || "").trim().toLowerCase();
  const label = String(room.room_label || room.room_type || "").toLowerCase();
  const f = feat.get(lid) || { main: false, otherLiving: false, garden: false, kitchens: 0 };
  if (MAIN_LEVEL.test(lvl)) f.main = true; else if (lvl && !OUT_LEVEL.test(lvl)) f.otherLiving = true;
  if (GARDEN_LEVEL.test(lvl)) f.garden = true;
  if (label.includes("kitchen")) f.kitchens++;
  feat.set(lid, f);
}
const setFlag = async (col: string, ids: string[]) => {
  await supabase.from("listing_rows").update({ [col]: false }).eq("normalized_city", searchKey);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from("listing_rows").update({ [col]: true }).in("id", ids.slice(i, i + 200));
    if (error) console.warn(`Could not set ${col}: ${error.message}`);
  }
};
const entries = [...feat.entries()];
await setFlag("single_level", entries.filter(([, f]) => f.main && !f.otherLiving).map(([id]) => id));
await setFlag("has_garden_suite", entries.filter(([, f]) => f.garden).map(([id]) => id));
const byKitchens = new Map<number, string[]>();
for (const [id, f] of entries) { if (!byKitchens.has(f.kitchens)) byKitchens.set(f.kitchens, []); byKitchens.get(f.kitchens)!.push(id); }
for (const [n, ids] of byKitchens) for (let i = 0; i < ids.length; i += 200) {
  const { error } = await supabase.from("listing_rows").update({ kitchen_count: n }).in("id", ids.slice(i, i + 200));
  if (error) console.warn(`Could not set kitchen_count: ${error.message}`);
}
const twoKitchenIds = entries.filter(([, f]) => f.kitchens >= 2).map(([id]) => id);
for (let i = 0; i < twoKitchenIds.length; i += 200) {
  await supabase.from("listing_rows").update({ has_suite: true }).in("id", twoKitchenIds.slice(i, i + 200));
}
console.log(`Room features: ${entries.length} listings checked, ${twoKitchenIds.length} with 2+ kitchens.`);
/* detached-suite-v1: carriage house / garden suite / cottage from the description (houses only, not "potential") */
{
  const POS = /(carriage house|coach house|garden suite|laneway (home|house)|detached (suite|cottage|guest ?house|dwelling|unit)|separate cottage|guest cottage|backyard cottage)/;
  const NEG = /(potential|possib|room (for|to)|space for|zon(ed|ing)|allows? for|ability to|opportunity|future|could (add|build)|build (a|your))[^.]{0,40}(carriage|coach|garden suite|laneway|detached)/;
  const detachedIds: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("listing_rows").select("id, description, normalized_type").eq("normalized_city", searchKey).range(from, from + 999);
    if (error) { console.warn(`Could not read descriptions: ${error.message}`); break; }
    for (const row of data || []) {
      const t = String(row.description || "").toLowerCase();
      if (row.normalized_type === "house" && POS.test(t) && !NEG.test(t)) detachedIds.push(String(row.id));
    }
    if (!data || data.length < 1000) break;
  }
  await setFlag("has_detached_suite", detachedIds);
  console.log(`Detached suites: ${detachedIds.length}.`);
  /* mls-features-v1: heat pump, AC, fireplace, parking from MLS details */
  {
    const hp: string[] = [], ac: string[] = [], fp: string[] = [], byParking = new Map<number, string[]>();
    for (const l of allListings as any[]) {
      const id = String(l?.mlsNumber || l?.id || ""); if (!id) continue;
      const d = l?.details || {};
      const heat = `${d.heating || ""} ${d.airConditioning || ""}`.toLowerCase();
      if (heat.includes("heat pump")) { hp.push(id); ac.push(id); }
      else if (/(air condition|central air|wall unit)/.test(String(d.airConditioning || "").toLowerCase())) ac.push(id);
      if (/^[1-9]/.test(String(d.numFireplaces ?? ""))) fp.push(id);
      const p = Number(d.numParkingSpaces); if (Number.isFinite(p) && p > 0) { if (!byParking.has(p)) byParking.set(p, []); byParking.get(p)!.push(id); }
    }
    await setFlag("has_heat_pump", hp); await setFlag("has_ac", ac); await setFlag("has_fireplace", fp);
    for (const [n, ids] of byParking) for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from("listing_rows").update({ parking_spaces: n }).in("id", ids.slice(i, i + 200));
      if (error) console.warn(`Could not set parking_spaces: ${error.message}`);
    }
    console.log(`MLS features: ${hp.length} heat pump, ${ac.length} AC, ${fp.length} fireplace.`);
    /* shop-flag-v1 */
    const SHOP = /(workshop|\b(detached|heated|insulated|wired|powered|large|big|huge|separate|double|massive|oversized)\s+(garage\s*\/\s*)?shop\b|garage\s*\/\s*shop|shop\s*\/\s*garage|\bshop\s+(with|has|is|offers|features)\b|\d+\s*(sq\.?\s*ft\.?|sf|sqft|square feet|ft)\s+shop\b|\d+\s*[x×]\s*\d+\s*(ft\.?\s+)?shop\b)/i;
    const shopIds = (allListings as any[]).filter((l) => SHOP.test(String(l?.details?.description || l?.description || ""))).map((l) => String(l?.mlsNumber || l?.id || "")).filter(Boolean);
    /* shop-rooms-v1 */ { const ft = (v: any) => Number(String(v ?? "").match(/^\d+/)?.[0] || 0); for (const rm of (roomRows as any[])) { if (String(rm?.room_type || "").toLowerCase() !== "workshop") continue; if (rm?.level === "Other" || ft(rm?.width) * ft(rm?.length) >= 200) { const id = String(rm?.listing_id || ""); if (id && !shopIds.includes(id)) shopIds.push(id); } } }
    await setFlag("has_shop", shopIds); console.log(`Shops: ${shopIds.length}.`);
  }
}

const threePlusBedsSameFloorIds =
  [
    ...bedroomCountsByListing.entries(),
  ]
    .filter(
      ([, levelCounts]) =>
        [...levelCounts.values()].some(
          (count) => count >= 3
        )
    )
    .map(
      ([listingId]) =>
        listingId
    );
const fourPlusBedsSameFloorIds =
  [
    ...bedroomCountsByListing.entries(),
  ]
    .filter(
      ([, levelCounts]) =>
        [...levelCounts.values()].some(
          (count) => count >= 4
        )
    )
    .map(
      ([listingId]) =>
        listingId
    );
const {
  error: clearBedsTogetherError,
} = await supabase
  .from("listing_rows")
  .update({
    three_plus_beds_same_floor:
      false
  })
  .eq(
    "normalized_city",
    searchKey
  );

if (clearBedsTogetherError) {
  throw new Error(
    `Could not reset three_plus_beds_same_floor: ${clearBedsTogetherError.message}`
  );
}

for (
  let i = 0;
  i <
  threePlusBedsSameFloorIds.length;
  i += 200
) {
  const chunk =
    threePlusBedsSameFloorIds.slice(
      i,
      i + 200
    );

  const {
    error: bedsTogetherUpdateError,
  } = await supabase
    .from("listing_rows")
    .update({
      three_plus_beds_same_floor:
        true
    })
    .in("id", chunk);

  if (bedsTogetherUpdateError) {
    throw new Error(
      `Could not set three_plus_beds_same_floor: ${bedsTogetherUpdateError.message}`
    );
  }
}
const {
  error: clearFourBedsTogetherError,
} = await supabase
  .from("listing_rows")
  .update({
    four_plus_beds_same_floor:
      false
  })
  .eq(
    "normalized_city",
    searchKey
  );

if (clearFourBedsTogetherError) {
  throw new Error(
    `Could not reset four_plus_beds_same_floor: ${clearFourBedsTogetherError.message}`
  );
}

for (
  let i = 0;
  i <
  fourPlusBedsSameFloorIds.length;
  i += 200
) {
  const chunk =
    fourPlusBedsSameFloorIds.slice(
      i,
      i + 200
    );

  const {
    error: fourBedsTogetherUpdateError,
  } = await supabase
    .from("listing_rows")
    .update({
      four_plus_beds_same_floor:
        true
    })
    .in("id", chunk);

  if (fourBedsTogetherUpdateError) {
    throw new Error(
      `Could not set four_plus_beds_same_floor: ${fourBedsTogetherUpdateError.message}`
    );
  }
}

console.log(
  `Marked ${fourPlusBedsSameFloorIds.length} listings as having at least 4 bedrooms on the same floor.`
);
console.log(
  `Marked ${threePlusBedsSameFloorIds.length} listings as having at least 3 bedrooms on the same floor.`
);

const metadata = {
      mode: "direct_rebuild",
      searchKey,
      citiesFetched: citiesToFetch,
      boardId: boardId || null,
      rebuild: rebuildResult
    };

    const {
      error: completeRunError
    } = await supabase
      .from("listing_refresh_runs")
      .update({
        status: "completed",
        completed_at:
          new Date().toISOString(),
        pages_fetched:
          stats.pagesFetched,
        records_received:
          stats.recordsReceived,
        records_upserted:
          stats.uniqueRecords,
        metadata
      })
      .eq("id", runId);

    if (completeRunError) {
      console.error(
        "Could not complete refresh run:",
        completeRunError
      );
    }

    await updateMarketStatus({
      last_refresh_status: "completed",
      last_error: null,
      success: true
    });

    return {
      ok: true,
      mode: "direct_rebuild",
      runId,
      city: rawCity,
      searchKey,
      citiesFetched: citiesToFetch,
      pagesFetched:
        stats.pagesFetched,
      recordsReceived:
        stats.recordsReceived,
      totalFetched:
        stats.uniqueRecords,
      rowsRebuilt:
        rebuildResult.rowsUpserted,
      rebuild: rebuildResult,
      message:
        "Fresh listings were normalized and written directly to listing_rows successfully."
    };
  } catch (error: any) {
    const message =
      error?.message ||
      "Unknown refresh error";

    console.error(
      `Listing refresh failed for ${rawCity}:`,
      error
    );

    const metadata = {
      mode: "direct_rebuild",
      searchKey,
      citiesFetched: citiesToFetch,
      boardId: boardId || null
    };

    const {
      error: failRunError
    } = await supabase
      .from("listing_refresh_runs")
      .update({
        status: "failed",
        completed_at:
          new Date().toISOString(),
        pages_fetched:
          stats.pagesFetched,
        records_received:
          stats.recordsReceived,
        records_upserted:
          stats.uniqueRecords,
        error_message:
          message.slice(0, 4000),
        metadata
      })
      .eq("id", runId);

    if (failRunError) {
      console.error(
        "Could not mark refresh run failed:",
        failRunError
      );
    }

    await updateMarketStatus({
      last_refresh_status: "failed",
      last_error: message
    });

    throw error;
  }
}





