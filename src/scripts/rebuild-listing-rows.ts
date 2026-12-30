import "dotenv/config";

import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { GULF_ISLAND_AREAS } from "../lib/gulfIslands";
import { waterfrontKind } from "../lib/waterfrontKind";

const supabase = createClient(
  process.env.PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const clean = (v: any) => String(v || "").toLowerCase().trim();



function isKnownTownhouse(listing: any, address: string) {
  const building = clean(getBuildingName(listing));

  return (
    address.includes("doumont road") ||
    building.includes("painted village")
  );
}
export const getNormalizedAddress = (listing: any) => {
  const addressObj =
    typeof listing?.address === "object" && listing.address !== null
      ? listing.address
      : null;

  const rawAddressObj =
    typeof listing?.raw?.address === "object" && listing.raw.address !== null
      ? listing.raw.address
      : null;

  const built = [
  addressObj?.unitNumber || addressObj?.unit || addressObj?.suite,
  addressObj?.streetNumber,
  addressObj?.streetName,
  addressObj?.streetSuffix
]
    .filter(Boolean)
    .join(" ")
    .trim();

  const rawBuilt = [
  rawAddressObj?.unitNumber || rawAddressObj?.unit || rawAddressObj?.suite,
  rawAddressObj?.streetNumber,
  rawAddressObj?.streetName,
  rawAddressObj?.streetSuffix
]
    .filter(Boolean)
    .join(" ")
    .trim();

  return String(
    built ||
      rawBuilt ||
      addressObj?.streetAddress ||
      rawAddressObj?.streetAddress ||
      addressObj?.full ||
      rawAddressObj?.full ||
      listing?.fullAddress ||
      listing?.addressText ||
      listing?.raw?.addressText ||
      ""
  ).trim();
};
const text = (v: any) => String(v || "").trim();

const numOrNull = (v: any) => {
  const n = Number(String(v || "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n !== 0 ? n : null;
};

const intOrNull = (v: any) => {
  const n = numOrNull(v);
  return n === null ? null : Math.round(n);
};

const getId = (listing: any) =>
  String(
    listing?.mls_number ||
      listing?.mlsNumber ||
      listing?.mls ||
      listing?.id ||
      listing?.repliers_listing_id ||
      listing?.raw?.mlsNumber ||
      ""
  ).replace(/[^0-9]/g, "");

const getAddress = (listing: any) =>
  text(
    listing?.address ||
      listing?.fullAddress ||
      listing?.details?.address ||
      listing?.address?.streetAddress ||
      listing?.address?.full ||
      listing?.raw?.address
  );

const getCity = (listing: any, snapshot: any) =>
  text(
    listing?.city ||
      listing?.address?.city ||
      listing?.details?.city ||
      listing?.raw?.city ||
      snapshot?.city
  );

export const getLat = (listing: any) =>
  numOrNull(
    listing?.lat ||
      listing?.latitude ||
      listing?.map?.lat ||
      listing?.map?.latitude ||
      listing?.address?.lat ||
      listing?.address?.latitude ||
      listing?.details?.lat ||
      listing?.details?.latitude ||
      listing?.raw?.lat ||
      listing?.raw?.latitude ||
      listing?.raw?.map?.lat ||
      listing?.raw?.map?.latitude
  );

export const getLng = (listing: any) =>
  numOrNull(
    listing?.lng ||
      listing?.lon ||
      listing?.longitude ||
      listing?.map?.lng ||
      listing?.map?.lon ||
      listing?.map?.longitude ||
      listing?.address?.lng ||
      listing?.address?.lon ||
      listing?.address?.longitude ||
      listing?.details?.lng ||
      listing?.details?.lon ||
      listing?.details?.longitude ||
      listing?.raw?.lng ||
      listing?.raw?.lon ||
      listing?.raw?.longitude ||
      listing?.raw?.map?.lng ||
      listing?.raw?.map?.lon ||
      listing?.raw?.map?.longitude
  );

export const normalizeType = (listing: any) => {
  /*
   * The MLS "style" field is the clearest signal of the
   * physical form buyers care about.
   *
   * Examples from Nanaimo:
   *   CondoProperty + Single Family + Apartment -> condo
   *   CondoProperty + Single Family + House     -> house
   *   CondoProperty + Single Family + Duplex    -> multi-family
   */
  const styleText = clean(
    [
      listing?.details?.style,
      listing?.raw?.details?.style,
      listing?.style,
      listing?.raw?.style
    ]
      .filter(Boolean)
      .join(" ")
  );

  const propertyTypeText = clean(
    [
      listing?.details?.propertyType,
      listing?.details?.propertySubType,
      listing?.details?.buildingType,

      listing?.raw?.details?.propertyType,
      listing?.raw?.details?.propertySubType,
      listing?.raw?.details?.buildingType,

      listing?.propertyType,
      listing?.property_type
    ]
      .filter(Boolean)
      .join(" ")
  );

  const classText = clean(
    [
      listing?.class,
      listing?.raw?.class
    ]
      .filter(Boolean)
      .join(" ")
  );

  const secondaryTypeText = clean(
    [
      listing?.type,
      listing?.details?.type,
      listing?.details?.sType,
      listing?.raw?.type,
      listing?.raw?.details?.type,
      listing?.raw?.details?.sType,
      listing?.raw?.s_type,
      listing?.raw?.sType
    ]
      .filter(Boolean)
      .join(" ")
  );

  const remarksText = clean(
    [
      listing?.description,
      listing?.remarks,
      listing?.publicRemarks,
      listing?.public_remarks,
      listing?.marketingRemarks,
      listing?.marketing_remarks,

      listing?.details?.description,
      listing?.details?.remarks,
      listing?.details?.publicRemarks,

      listing?.raw?.description,
      listing?.raw?.remarks,
      listing?.raw?.publicRemarks,
      listing?.raw?.public_remarks,
      listing?.raw?.marketingRemarks,
      listing?.raw?.marketing_remarks,

      listing?.raw?.details?.description,
      listing?.raw?.details?.remarks,
      listing?.raw?.details?.publicRemarks
    ]
      .filter(Boolean)
      .join(" ")
  );

  const address = clean(
    getNormalizedAddress(listing) ||
      getAddress(listing) ||
      ""
  );

  const FORCE_HOUSE_STREETS = [
    "maveric",
    "garside",
    "quarry",
    "nimpkish lake",
    "henderson lake",
    "cedar grove"
  ];

  // land-style-v1: MLS style "Land" (Matrix class RLND) is a lot, whatever else the record says
  if (/\bland\b/.test(styleText)) {
    return "land";
  }

  if (
    FORCE_HOUSE_STREETS.some((street) =>
      address.includes(street)
    )
  ) {
    return "house";
  }

  /*
   * 1. STYLE FIRST
   */
  if (
    styleText.includes("manufactured") ||
    styleText.includes("mobile") ||
    styleText.includes("modular") ||
    styleText.includes("park model")
  ) {
    return "mobile";
  }

  if (
    styleText.includes("townhouse") ||
    styleText.includes("townhome") ||
    styleText.includes("row house") ||
    styleText.includes("row/townhouse") ||
    styleText.includes("patio home")
  ) {
    return "townhouse";
  }

  if (styleText.includes("apartment")) {
    return "condo";
  }

  if (
    styleText.includes("duplex") ||
    styleText.includes("triplex") ||
    styleText.includes("fourplex") ||
    styleText.includes("multi-family") ||
    styleText.includes("multifamily") ||
    styleText.includes("multi family")
  ) {
    return "multi-family";
  }

  if (
    styleText.includes("house") ||
    styleText.includes("detached") ||
    styleText.includes("single family") ||
    styleText.includes("single-family")
  ) {
    return "house";
  }

  /*
   * 2. MORE SPECIFIC STRUCTURED PROPERTY FIELDS
   */
  if (
    propertyTypeText.includes("commercial") ||
    propertyTypeText.includes("office") ||
    propertyTypeText.includes("retail") ||
    propertyTypeText.includes("industrial") ||
    propertyTypeText.includes("business")
  ) {
    return "commercial";
  }

  if (
    propertyTypeText.includes("manufactured") ||
    propertyTypeText.includes("mobile") ||
    propertyTypeText.includes("modular") ||
    propertyTypeText.includes("park model")
  ) {
    return "mobile";
  }

  if (
    propertyTypeText.includes("townhouse") ||
    propertyTypeText.includes("townhome") ||
    propertyTypeText.includes("row house") ||
    propertyTypeText.includes("row/townhouse")
  ) {
    return "townhouse";
  }

  if (
    propertyTypeText.includes("apartment") ||
    propertyTypeText.includes("condominium") ||
    propertyTypeText.includes("condo")
  ) {
    return "condo";
  }

  if (
    propertyTypeText.includes("duplex") ||
    propertyTypeText.includes("triplex") ||
    propertyTypeText.includes("fourplex") ||
    propertyTypeText.includes("multi-family") ||
    propertyTypeText.includes("multifamily") ||
    propertyTypeText.includes("multi family")
  ) {
    return "multi-family";
  }

  if (
    propertyTypeText.includes("detached") ||
    propertyTypeText.includes("strata house") ||
    propertyTypeText.includes("house") ||
    propertyTypeText.includes("sfd")
  ) {
    return "house";
  }

  if (
    propertyTypeText.includes("vacant land") ||
    propertyTypeText.includes("bare land") ||
    propertyTypeText.includes("building lot") ||
    propertyTypeText === "land" ||
    propertyTypeText.includes("acreage")
  ) {
    return "land";
  }

  /*
   * Important:
   * "Single Family" by itself is NOT enough to call a listing a house.
   * In this feed, apartment condos can also have propertyType = Single Family.
   */

  /*
   * 3. SECONDARY STRUCTURED FIELDS
   */
  if (
    secondaryTypeText.includes("manufactured") ||
    secondaryTypeText.includes("mobile")
  ) {
    return "mobile";
  }

  if (
    secondaryTypeText.includes("townhouse") ||
    secondaryTypeText.includes("townhome")
  ) {
    return "townhouse";
  }

  if (secondaryTypeText.includes("apartment")) {
    return "condo";
  }

  if (
    secondaryTypeText.includes("duplex") ||
    secondaryTypeText.includes("triplex") ||
    secondaryTypeText.includes("fourplex") ||
    secondaryTypeText.includes("multi-family") ||
    secondaryTypeText.includes("multifamily") ||
    secondaryTypeText.includes("multi family")
  ) {
    return "multi-family";
  }

  if (
    secondaryTypeText.includes("detached") ||
    secondaryTypeText.includes("house")
  ) {
    return "house";
  }

  if (
    secondaryTypeText.includes("vacant land") ||
    secondaryTypeText.includes("bare land") ||
    secondaryTypeText === "land"
  ) {
    return "land";
  }

  /*
   * 4. MLS CLASS FALLBACK
   */
  if (
    classText.includes("townhouse") ||
    classText.includes("townhome")
  ) {
    return "townhouse";
  }

  if (classText.includes("condo")) {
    return "condo";
  }

  if (
    classText.includes("single family") ||
    classText.includes("house") ||
    classText.includes("residential")
  ) {
    return "house";
  }

  if (classText.includes("land")) {
    return "land";
  }

  /*
   * 5. BED/BATH FALLBACK
   */
  const rawBeds =
    listing?.beds ??
    listing?.bedrooms ??
    listing?.details?.numBedrooms ??
    listing?.details?.bedrooms ??
    listing?.raw?.details?.numBedrooms ??
    listing?.raw?.details?.bedrooms;

  const rawBaths =
    listing?.baths ??
    listing?.bathrooms ??
    listing?.details?.numBathrooms ??
    listing?.details?.bathrooms ??
    listing?.raw?.details?.numBathrooms ??
    listing?.raw?.details?.bathrooms;

  const beds = Number(rawBeds);
  const baths = Number(rawBaths);

  if (
    Number.isFinite(beds) &&
    Number.isFinite(baths) &&
    beds === 0 &&
    baths === 0
  ) {
    return "land";
  }

  /*
   * 6. REMARKS LAST
   */
  if (
    remarksText.includes("manufactured home") ||
    remarksText.includes("mobile home") ||
    remarksText.includes("park model")
  ) {
    return "mobile";
  }

  if (
    remarksText.includes("townhouse") ||
    remarksText.includes("townhome")
  ) {
    return "townhouse";
  }

  if (
    remarksText.includes("single family home") ||
    remarksText.includes("single-family home") ||
    remarksText.includes("detached home") ||
    remarksText.includes("detached residence")
  ) {
    return "house";
  }

  if (
    remarksText.includes("condominium unit") ||
    remarksText.includes("condo unit") ||
    remarksText.includes("apartment unit")
  ) {
    return "condo";
  }

  if (
    remarksText.includes("vacant land") ||
    remarksText.includes("bare land") ||
    remarksText.includes("building lot") ||
    remarksText.includes("vacant lot")
  ) {
    return "land";
  }

  return "other";
};

const PARKSVILLE_MARKET_CITIES = new Set([
  "errington", "coombs", "hilliers", "french creek", "fairwinds", "qualicum north", "little qualicum river village", "bowser/deep bay", "bowser", "deep bay",
  "parksville",
  "nanoose bay",
  "qualicum beach"
]);

const COLUMBIA_VALLEY_MARKET_CITIES = new Set(["invermere", "windermere", "radium hot springs", "panorama"]);

const DUNCAN_MARKET_CITIES = new Set([
  /* ladysmith-own-site-v1: Ladysmith has its own site, so keep its own city label */ "cowichan station/glenora", "shawnigan lake", "mill bay", "cobble hill",
  "duncan",
  "chemainus",
  "cowichan bay",
  "cowichan station glenora",
  "crofton",
  "east duncan",
  "honeymoon bay",
  "lake cowichan",
  "saltair",
  "west duncan",
  "youbou"
]);
const BUILDING_ALIASES: Record<string, string> = {
  "pacifica": "old city",
  "the 1615 residences": "old city",
  "91 chapel": "old city",
  "cameron island": "old city",
  "harbour city one": "old city",
  "prospect at harbourview district": "old city",
  "lumina at harbourview district": "old city",
  "aqua residence": "old city",
  "harbour towers": "old city",
  "channel view": "old city",

  "the fountains": "north nanaimo",
  "the texada": "north nanaimo",
  "texada": "north nanaimo",
  "long lake heights": "north nanaimo",
  "longlake heights": "north nanaimo",
  "long lake manor": "north nanaimo",
  "deerwood estates": "north nanaimo",
  "deerwood place": "north nanaimo",
  "deerwood place estates": "north nanaimo",
  "newport vista village": "north nanaimo",
  "newport": "north nanaimo",
  "royal vista": "north nanaimo",
  "oceancrest": "north nanaimo",
  "eaglepoint bayview": "north nanaimo",
  "eagle point bayview": "north nanaimo",
  "eagle point": "north nanaimo",
  "victoria estates": "north nanaimo",
  "resort on the lake": "north nanaimo",
  "the shores": "north nanaimo",
  "waterton place": "north nanaimo",

  "painted village": "south nanaimo",
  "village on third": "south nanaimo",
  "the southbend": "south nanaimo",
  "studio na": "south nanaimo",
  "timberlands mhp": "south nanaimo",

  "bowen terraces": "central nanaimo",
  "bowen terrace": "central nanaimo",
  "meredith court": "central nanaimo",

  "edgewood": "jingle pot",
  "edgewood estates": "jingle pot",
  "edgewood properties": "jingle pot",
  "songbird place": "jingle pot",

  "pacific ridge": "hammond bay",
  "rocky point": "hammond bay",
  "the plateau at rocky point": "hammond bay",
  "sunshine ridge": "hammond bay",

  "country club": "departure bay",
  "linley valley estates": "departure bay",

  "sharman mhp": "pleasant valley",

  "lumina": "old city",

  "longwood": "north nanaimo",
  "longwood estates": "north nanaimo",
  "longwood station": "north nanaimo",
  "thornbridge at longwood": "north nanaimo",
  "the met": "north nanaimo",
  "dover condos": "north nanaimo",
  "dover condominiums": "north nanaimo",
   "dover view estates": "north nanaimo",
  "winchelsea": "north nanaimo",
  "rocklands at rutherford": "north nanaimo",

  // Parksville / Oceanside complexes
  "craig bay": "pq nanoose",
  "craig bay-arbutus grove": "pq nanoose",

  "fairwinds": "pq fairwinds",

  "morningstar ridge": "pq french creek",
  "morningstar": "pq french creek",
  "columbia beach": "pq french creek",

  "sunrise ridge": "pq parksville",
  "sunrise ridge resort": "pq parksville",
  "sunrise ridge resorts": "pq parksville",
  "sunrise ridge waterfront resort": "pq parksville",

  "the beach club": "pq parksville",
  "beach club": "pq parksville",
  "beach club resort": "pq parksville",
  "the beach club residences": "pq parksville",
  "residences at the beach club": "pq parksville",

  "mosaic": "pq parksville",
  "mosaic ii": "pq parksville",

  "windsor court": "pq parksville",
  "the pacific grande": "pq parksville",

   "oceanside village resort": "pq french creek",
  "ocean sands": "pq french creek",
  "ocean sands resort": "pq french creek",

  "spider lake springs resort": "pq qualicum north",
  "qualicum river estates": "pq qualicum north",
  "horne lake": "pq qualicum north",
  "horne lake community": "pq qualicum north",
  "horne lake caves road": "pq qualicum north",

  "qualicum landing": "pq qualicum beach",
  "qualicum college heights": "pq qualicum beach",
  "qualicum place": "pq qualicum beach",

  "lqrv": "pq little qualicum river village",

  "beachcomber": "pq nanoose",
  "pacific shores nature resort": "pq nanoose",
  "craig creek estates": "pq nanoose",
  "wall beach": "pq nanoose",
  "shorewater": "pq nanoose",
  "schooner house": "pq nanoose",
  "schooner ridge": "pq nanoose",
  "schooner bay manufactured home park": "pq nanoose",

  "baywater estates": "pq qualicum beach",
  "shelter ridge": "pq qualicum beach",
  "gracewood": "pq qualicum beach",
  "the westerly": "pq qualicum beach",
  "the bluffs": "pq qualicum beach",
  "eaglewood": "pq qualicum beach",
  "cameron beach": "pq qualicum beach",
  "eaglecrest": "pq qualicum beach",
  "the cedars": "pq qualicum beach",

  "wembley crossing": "pq parksville",
  "whembley crossing": "pq parksville",
  "wembley place": "pq parksville",
  "laurel park": "pq parksville",
  "riverbend townhomes": "pq parksville",
  "the meadows": "pq parksville",
  "meadows": "pq parksville",
  "parksville mobile home park": "pq parksville",
  "aurora mobile home park": "pq parksville",
  "aurora estates": "pq parksville",
  "cedarwood way": "pq parksville",

  "tanglewood": "pq parksville",
  "shellybrook park": "pq parksville",
  "emerald estates": "pq parksville",
    "tulip ave duplex": "pq parksville",

  "the willows": "pq parksville",
  "chelsea court": "pq parksville",
  "parklane place": "pq parksville",
  "the onyx": "pq parksville",
  "the 180": "pq parksville",
  "100 lombardy": "pq parksville",
  "st. andrew's lane": "pq parksville",
  "azalea terrace": "pq parksville",

  "oceanside": "pq nanoose",
  "oceanside subdivision": "pq nanoose",
  "oceanwood gardens": "pq nanoose",
  "ocean trails": "pq nanoose",
  "seaside village": "pq nanoose",
  "pebble beach": "pq nanoose",
  "bayside village": "pq nanoose",

  "rockcliffe park": "pq qualicum beach",
  "oak point estates": "pq qualicum beach",
  "parkwood place": "pq qualicum beach",
  "parkwood": "pq qualicum beach",
  "villa rose": "pq qualicum beach",
  "villa lila": "pq qualicum beach",
  "shoreline": "pq qualicum beach",
  "glen eagle": "pq qualicum beach",
  "evergreens": "pq qualicum beach",

  "river edge": "pq little qualicum river village",

    "aerie estates": "pq qualicum north",
  "chinook park": "pq qualicum north",
  "ermineskin": "pq qualicum north",
  "upland properties in dashwood": "pq qualicum north",

  "uplands": "pq qualicum beach",
  "ashleigh manor": "pq parksville",
  "ocean park gardens": "pq parksville",
  "eyres estates": "pq parksville",
  "bridgewater lane": "pq parksville",
  "avista place": "pq parksville",
  "fern tree place": "pq parksville",

  "west ridge": "pq qualicum beach",
  "coach house": "pq qualicum beach"
};

const getBuildingName = (listing: any) => {
  const rawArea = clean(
    listing?.normalized_area ||
      listing?.area ||
      listing?.subArea ||
      listing?.neighborhood ||
      listing?.community ||
      listing?.district ||
      listing?.address?.neighborhood ||
      listing?.address?.area ||
      listing?.details?.area ||
      listing?.details?.subArea ||
      listing?.raw?.area ||
      listing?.raw?.subArea
  );



  const cleanedArea = rawArea
  .replace(/^na\s+/i, "")
  .replace(/^nanaimo\s+/i, "")
  .trim();

  return BUILDING_ALIASES[rawArea] ? rawArea : null;
};

const AREA_ALIASES: Record<string, Record<string, string>> = {
    nanaimo: {
    "na brechin hill": "brechin hill",
    "brechin hill": "brechin hill",

    "na cedar": "cedar",
    "cedar": "cedar",

    "na central nanaimo": "central nanaimo",
    "central nanaimo": "central nanaimo",

    "na chase river": "chase river",
    "chase river": "chase river",

    "na departure bay": "departure bay",
    "departure bay": "departure bay",

    "na diver lake": "diver lake",
    "diver lake": "diver lake",

    "na extension": "extension",
    "extension": "extension",

    "na hammond bay": "hammond bay",
    "hammond bay": "hammond bay",

    "na lower lantzville": "lower lantzville",
    "lower lantzville": "lower lantzville",

    "na north jingle pot": "north jingle pot",
    "north jingle pot": "north jingle pot",

    "na north nanaimo": "north nanaimo",
    "north nanaimo": "north nanaimo",

    "na old city": "old city",
    "old city": "old city",

    "na pleasant valley": "pleasant valley",
    "pleasant valley": "pleasant valley",

    "na south jingle pot": "south jingle pot",
    "south jingle pot": "south jingle pot",

    "na south nanaimo": "south nanaimo",
    "south nanaimo": "south nanaimo",

    "na university district": "university district",
    "university district": "university district",

    "na uplands": "uplands",
    "uplands": "uplands",

        // Cleanup aliases
    "northridge": "north nanaimo",
    "rutherford heights": "north nanaimo",
    "brechin": "brechin hill",
    "cilaire": "departure bay",
    "newcastle": "brechin hill",
    "dufferin heights": "central nanaimo",
    "hawthorne": "old city",
    "prospect": "old city",
    "coal town way": "old city",
    "vanderneuk": "south nanaimo",

    // Building / complex cleanup
    "lakeview terrace": "diver lake",
    "lakeside estates": "diver lake",
    "lakeside terrace": "diver lake",
    "cathers lake": "diver lake",

    "seascape manor": "departure bay",
    "oceanview terrace": "departure bay",
    "pacific view terrace": "departure bay",

    "rockwood heights": "old city",
    "the seven": "old city",
    "the beacon": "old city",
    "seven sails": "old city",
    "cavan place": "old city",
    "seafield place": "old city",

    "long lake heights estates": "uplands",
    "uplands estates": "uplands",
    "wellington view": "uplands",

    "peartree meadows": "pleasant valley",
    "madrona village": "pleasant valley",

    "millstream court": "south nanaimo",
    "floral woods": "south nanaimo",

    "bare land strata on strata plan": "unknown",
    "duplex": "unknown",

    // Final small-complex cleanup
    "tulsa views": "central nanaimo",
    "sherwood manor": "central nanaimo",
    "bradley manor": "central nanaimo",
    "delray place": "central nanaimo",
    "mallard place": "central nanaimo",

    "barrington": "hammond bay",
    "barrington heights": "hammond bay",
    "barrington rd": "hammond bay",
    "old victoria rd": "south nanaimo",

    "seabird mobile home park": "south nanaimo",
    "sherman mobile park": "south nanaimo",
    "willow mobile home park": "south nanaimo",
    "mountain view manufactured home parl": "south nanaimo",

    "lakeside villa": "diver lake",
    "parkridge place": "diver lake",
    "lakewood village estates": "diver lake",

    "park place": "old city",
    "ross cromarty manor": "old city",
    "malaspina estates": "old city",
    "harbour heights": "old city",

    "the willows": "pleasant valley",
    "emerald woods": "pleasant valley",

    "carmanah mews": "north nanaimo",
    "eaglepoint": "north nanaimo",
    "anderson ridge": "north nanaimo",
    "rockridge estates": "north nanaimo",
    "oceanside estates": "north nanaimo",
    "arbutus rock": "north nanaimo",

    "harbour ridge manor": "departure bay",
    "york place": "departure bay",
    "highlands": "departure bay",

    "amblewood village": "uplands",
    "prideaux gardens": "old city",
    "maveric place": "central nanaimo",
    "vivo": "old city",
    "inn of the sea": "cedar",
    "arcropolis": "old city",
    "maple tree village": "south nanaimo",

    // Remaining one-offs
    "aurora heights": "north nanaimo",
    "sherwood forest": "north jingle pot",
    "millstone pointe": "old city",
    "cedar grove villas": "cedar",
    "oakwood": "central nanaimo",
    "na upper lantzville": "upper lantzville",
    "upper lantzville": "upper lantzville"
  },

    lantzville: {
    "lantzville": "lantzville",
    "upper lantzville": "upper lantzville",
    "lower lantzville": "lower lantzville"
  },

 parksville: {
  "parksville": "pq parksville",
  "pq parksville": "pq parksville",
  "pa parksville": "pq parksville",

  "bowser/deep bay": "pq bowser/deep bay",
  "bowser deep bay": "pq bowser/deep bay",
  "pq bowser/deep bay": "pq bowser/deep bay",
  "pq bowser deep bay": "pq bowser/deep bay",
  "deep bay": "pq bowser/deep bay",
  "bowser": "pq bowser/deep bay",

  "errington/coombs/hilliers": "pq errington/coombs/hilliers",
  "errington coombs hilliers": "pq errington/coombs/hilliers",
  "pq errington/coombs/hilliers": "pq errington/coombs/hilliers",
  "pq errington coombs hilliers": "pq errington/coombs/hilliers",
  "pa errington coombs hilliers": "pq errington/coombs/hilliers",
  "errington": "pq errington/coombs/hilliers",
  "coombs": "pq errington/coombs/hilliers",
  "hilliers": "pq errington/coombs/hilliers",

  "fairwinds": "pq fairwinds",
  "pq fairwinds": "pq fairwinds",

  "french creek": "pq french creek",
  "pq french creek": "pq french creek",
  "pa french creek": "pq french creek",

  "little qualicum river village": "pq little qualicum river village",
  "pq little qualicum river village": "pq little qualicum river village",

  "nanoose": "pq nanoose",
  "nanoose bay": "pq nanoose",
  "pq nanoose": "pq nanoose",
  "pq nanoose bay": "pq nanoose",
  "pa nanoose": "pq nanoose",
  "pa nanoose bay": "pq nanoose",

 "qualicum beach": "pq qualicum beach",
"qualicum beach town of": "pq qualicum beach",
"pq qualicum beach": "pq qualicum beach",
"qb qualicum beach": "pq qualicum beach",

  "qualicum north": "pq qualicum north",
  "pq qualicum north": "pq qualicum north",
},

  "campbell river": {
    "cr campbell river central": "campbell river central",
    "cr campbell river north": "campbell river north",
    "cr campbell river south": "campbell river south",
    "cr campbell river west": "campbell river west",
    "cr willow point": "willow point",

    "campbell river central": "campbell river central",
    "campbell river north": "campbell river north",
    "campbell river south": "campbell river south",
    "campbell river west": "campbell river west",
    "willow point": "willow point"
  },

  duncan: {
    "du chemainus": "chemainus",
    "du cowichan bay": "cowichan bay",
    "du cowichan station glenora": "cowichan station glenora",
    "du crofton": "crofton",
    "du east duncan": "east duncan",
    "du honeymoon bay": "honeymoon bay",
    "du ladysmith": "ladysmith",
    "du lake cowichan": "lake cowichan",
    "du saltair": "saltair",
    "du west duncan": "west duncan",
    "du youbou": "youbou",

    "chemainus": "chemainus",
    "cowichan bay": "cowichan bay",
    "cowichan station glenora": "cowichan station glenora",
    "crofton": "crofton",
    "east duncan": "east duncan",
    "honeymoon bay": "honeymoon bay",
    "ladysmith": "ladysmith",
    "lake cowichan": "lake cowichan",
    "saltair": "saltair",
    "west duncan": "west duncan",
    "youbou": "youbou"
  },

  saanich: {
    "se arbutus": "se arbutus",
    "se blenkinsop": "se blenkinsop",
    "se broadmead": "se broadmead",
    "se cadboro bay": "se cadboro bay",
    "se camosun": "se camosun",
    "se cedar hill": "se cedar hill",
    "se cordova bay": "se cordova bay",
    "se gordon head": "se gordon head",
    "se high quadra": "se high quadra",
    "se lake hill": "se lake hill",
    "se lambrick park": "se lambrick park",
    "se maplewood": "se maplewood",
    "se mt doug": "se mt doug",
    "se mt tolmie": "se mt tolmie",
    "se quadra": "se quadra",
    "se queenswood": "se queenswood",
    "se sunnymead": "se sunnymead",
    "se swan lake": "se swan lake",
    "se ten mile point": "se ten mile point",
    "sw beaver lake": "sw beaver lake",
    "sw elk lake": "sw elk lake",
    "sw gateway": "sw gateway",
    "sw glanford": "sw glanford",
    "sw gorge": "sw gorge",
    "sw granville": "sw granville",
    "sw interurban": "sw interurban",
    "sw layritz": "sw layritz",
    "sw marigold": "sw marigold",
    "sw northridge": "sw northridge",
    "sw portage inlet": "sw portage inlet",
    "sw prospect lake": "sw prospect lake",
    "sw royal oak": "sw royal oak",
    "sw rudd park": "sw rudd park",
    "sw strawberry vale": "sw strawberry vale",
    "sw tillicum": "sw tillicum",
    "sw west saanich": "sw west saanich"
  }
};

const normalizeArea = (listing: any, city: string) => {
  const normalizedCity = clean(city);

  const rawArea = clean(
    listing?.normalized_area ||
      listing?.address?.neighborhood ||
      listing?.address?.area ||
      listing?.area ||
      listing?.subArea ||
      listing?.neighborhood ||
      listing?.community ||
      listing?.district ||
      listing?.details?.area ||
      listing?.details?.subArea ||
      listing?.raw?.area ||
listing?.raw?.subArea ||
listing?.raw?.address?.area ||
listing?.raw?.address?.neighborhood ||
listing?.raw?.address?.community ||
listing?.raw?.details?.area ||
listing?.raw?.details?.subArea
  );



  const cleanedArea = rawArea
    .replace(/^na\s+/i, "")
    .replace(/^nanaimo\s+/i, "")
    .trim();

  // 1. Building aliases first
  for (const [building, normalized] of Object.entries(BUILDING_ALIASES)) {
    if (cleanedArea === building || rawArea === building) {
      return normalized;
    }
  }

  // 2. City area aliases second
  const aliases = AREA_ALIASES[normalizedCity] || {};

for (const [needle, normalized] of Object.entries(aliases)) {
  if (cleanedArea === needle || rawArea === needle) {
    return normalized;
  }
}
const addressText = clean(
  [
    getNormalizedAddress(listing),
    listing?.address?.street,
    listing?.address?.streetName,
    listing?.address?.full,
    listing?.address?.fullAddress,
    listing?.address,
    listing?.fullAddress
  ]
    .filter(Boolean)
    .join(" ")
);

  // Street-level Nanaimo fallbacks
  if (addressText.includes("barrington rd")) {
    return "hammond bay";
  }

  if (addressText.includes("old victoria rd")) {
    return "south nanaimo";
  }
  // 3. Kill garbage areas
  if (
    !cleanedArea ||
    cleanedArea === normalizedCity ||
    cleanedArea.includes("regional district") ||
    cleanedArea.includes("city of") ||
    cleanedArea.includes(",")
  ) {
    return "unknown";
  }

// Keep the raw area if we don't have a mapping
if (cleanedArea) {
  return cleanedArea;
}

return "unknown";
};

const normalizeImages = (listing: any) => {
  const imageInsights = [
    ...(Array.isArray(listing?.imageInsights?.images)
      ? listing.imageInsights.images
      : []),

    ...(Array.isArray(listing?.raw?.imageInsights?.images)
      ? listing.raw.imageInsights.images
      : []),
  ];

  const getImageKey = (value: any) => {
    const raw = String(value || "")
      .split("?")[0]
      .trim()
      .toLowerCase();

    return raw.split("/").pop() || raw;
  };

  const insightByImage = new Map<string, any>();

  for (const insight of imageInsights) {
    const insightImage =
      insight?.image ||
      insight?.url ||
      insight?.highRes ||
      insight?.mediumRes ||
      insight?.lowRes ||
      "";

    const key = getImageKey(insightImage);

    if (!key) continue;

    insightByImage.set(key, insight?.classification || null);
  }

  const candidates = [
    listing?.images,
    listing?.photo_urls,
    listing?.photos,
    listing?.imageUrls,
    listing?.raw?.images,
    listing?.raw?.photos,
  ];

  const images: any[] = [];
  const seen = new Set<string>();

  const addImage = (item: any) => {
    const url =
      typeof item === "string"
        ? item
        : item?.highRes ||
          item?.mediumRes ||
          item?.lowRes ||
          item?.url ||
          item?.image ||
          item?.src ||
          item?.href ||
          item?.large ||
          item?.medium ||
          item?.small ||
          "";

    if (!url) return;

    const stringUrl = String(url).trim();
    const key = getImageKey(stringUrl);

    if (!key || seen.has(key)) return;

    seen.add(key);

    const classification =
      typeof item === "object" && item
        ? item.classification ||
          insightByImage.get(key) ||
          null
        : insightByImage.get(key) || null;

    images.push({
      url: stringUrl,
      ...(classification
        ? {
            classification: {
              imageOf: String(
                classification.imageOf || ""
              ).trim(),

              prediction:
                Number(
                  classification.prediction
                ) || 0,
            },
          }
        : {}),
    });
  };

  for (const candidate of candidates) {
    if (!Array.isArray(candidate)) continue;

    for (const item of candidate) {
      addImage(item);
    }
  }

  const single =
    listing?.image_url ||
    listing?.photo_url ||
    listing?.thumbnail_url ||
    listing?.image ||
    listing?.raw?.image_url;

  if (single) {
    const before = images.length;

    addImage(single);

    if (images.length > before) {
      const added = images.pop();

      if (added) {
        images.unshift(added);
      }
    }
  }

  /*
   * Some Repliers responses may include imageInsights even when the
   * ordinary image collection is absent. Retain those as a fallback.
   */
  if (!images.length) {
    for (const insight of imageInsights) {
      addImage({
        url: insight?.image || insight?.url || "",
        classification: insight?.classification,
      });
    }
  }

  return images;
};

export const getYearBuilt = (listing: any) => {
  const candidates = [
    listing?.yearBuilt,
    listing?.year_built,
    listing?.details?.yearBuilt,
    listing?.details?.year_built,
    listing?.raw?.yearBuilt,
    listing?.raw?.year_built,
    listing?.raw?.details?.yearBuilt,
    listing?.raw?.details?.year_built,
  ];

  const maximumReasonableYear =
    new Date().getFullYear() + 2;

  for (const candidate of candidates) {
    const match = String(candidate ?? "").match(
      /\b(1[7-9]\d{2}|20\d{2}|21\d{2})\b/
    );

    if (!match) continue;

    const year = Number(match[1]);

    if (
      Number.isInteger(year) &&
      year >= 1700 &&
      year <= maximumReasonableYear
    ) {
      return year;
    }
  }

  return null;
};

export const getSqft = (listing: any) => {
  const direct =
    listing?.sqft ||
    listing?.square_feet ||
    listing?.squareFeet ||
    listing?.details?.sqft ||
    listing?.details?.squareFeet ||
    listing?.raw?.sqft ||
    listing?.raw?.squareFeet ||
    listing?.raw?.details?.sqft ||
    listing?.raw?.details?.squareFeet;

  if (direct) {
    const cleaned = String(direct).replace(/[^0-9.]/g, "");
    return cleaned ? Number(cleaned) : null;
  }

  const description = getDescription(listing);

  const match = description.match(
    /(?:~|approx\.?|approximately)?\s*([\d,]+)\s*(?:sq\.?\s*ft\.?|sqft|square feet)/i
  );

  if (match?.[1]) {
    return Number(match[1].replace(/,/g, ""));
  }

  return null;
};


export const getNormalizedLotSize = (listing: any) => {
  /* STRUCTURED REPLIERS LOT DATA */
  const structuredSquareFeet = Number(
    listing?.lot?.squareFeet || 0
  );

  const structuredAcres = Number(
    listing?.lot?.acres || 0
  );

  const structuredSize = Number(
    listing?.lot?.size || 0
  );

  const structuredMeasurement = String(
    listing?.lot?.measurement || ""
  )
    .trim()
    .toLowerCase();

  const hasStructuredSquareFeet =
    Number.isFinite(structuredSquareFeet) &&
    structuredSquareFeet > 0;

  const hasStructuredAcres =
    Number.isFinite(structuredAcres) &&
    structuredAcres > 0;

  const hasStructuredSize =
    Number.isFinite(structuredSize) &&
    structuredSize > 0;

  let finalSquareFeet: number | null =
    hasStructuredSquareFeet
      ? structuredSquareFeet
      : null;

  let finalAcres: number | null =
    hasStructuredAcres
      ? structuredAcres
      : null;

  if (
    hasStructuredSize &&
    !finalSquareFeet &&
    /square feet|sq\.?\s*ft|sqft/.test(
      structuredMeasurement
    )
  ) {
    finalSquareFeet = structuredSize;
  }

  if (
    hasStructuredSize &&
    !finalAcres &&
    /acres?|\bac\b/.test(
      structuredMeasurement
    )
  ) {
    finalAcres = structuredSize;
  }

  if (!finalSquareFeet && finalAcres) {
    finalSquareFeet = finalAcres * 43560;
  }

  if (!finalAcres && finalSquareFeet) {
    finalAcres = finalSquareFeet / 43560;
  }

  if (finalSquareFeet || finalAcres) {
    return {
      lotSizeSqft:
        finalSquareFeet
          ? Math.round(finalSquareFeet)
          : null,

      lotSizeAcres:
        finalAcres
          ? Number(finalAcres.toFixed(4))
          : null,
    };
  }

  const rawValue =
    listing?.lot_size ||
    listing?.lotSize ||
    listing?.lot_area ||
    listing?.lotArea ||
    listing?.details?.lotSize ||
    listing?.details?.lotArea ||
    listing?.raw?.lot_size ||
    listing?.raw?.lotSize ||
    listing?.raw?.details?.lotSize ||
    listing?.raw?.details?.lotArea ||
    null;

  const separateUnits = String(
    listing?.lot_size_units ||
      listing?.lotSizeUnits ||
      listing?.lot_units ||
      listing?.lotUnits ||
      listing?.details?.lotSizeUnits ||
      listing?.details?.lotAreaUnits ||
      listing?.raw?.details?.lotSizeUnits ||
      listing?.raw?.details?.lotAreaUnits ||
      ""
  )
    .trim()
    .toLowerCase();

  let value: unknown = rawValue;
  let units = separateUnits;

  if (
    rawValue &&
    typeof rawValue === "object"
  ) {
    value =
      rawValue.value ||
      rawValue.amount ||
      rawValue.size ||
      rawValue.area ||
      null;

    units = String(
      rawValue.units ||
        rawValue.unit ||
        rawValue.uom ||
        separateUnits ||
        ""
    )
      .trim()
      .toLowerCase();
  }

  const rawText = String(value || "").trim();
  const combinedText = `${rawText} ${units}`
    .trim()
    .toLowerCase();

  const numericValue = Number(
    rawText.replace(/,/g, "").replace(/[^0-9.]/g, "")
  );

  let acres: number | null = null;
  let squareFeet: number | null = null;

  if (
    Number.isFinite(numericValue) &&
    numericValue > 0
  ) {
    if (
      /\bacres?\b|\bac\b/.test(combinedText)
    ) {
      acres = numericValue;
      squareFeet = acres * 43560;
    } else if (
      /\bhectares?\b|\bha\b/.test(combinedText)
    ) {
      acres = numericValue * 2.47105381;
      squareFeet = acres * 43560;
    } else if (
      /sq\.?\s*ft|sqft|square\s*feet|square\s*foot|\bft2\b/.test(
        combinedText
      )
    ) {
      squareFeet = numericValue;
      acres = squareFeet / 43560;
    } else if (
      /sq\.?\s*m|sqm|square\s*met(?:er|re)s?|\bm2\b/.test(
        combinedText
      )
    ) {
      squareFeet = numericValue * 10.7639104;
      acres = squareFeet / 43560;
    }
  }

  if (!acres || !squareFeet) {
    const description = getDescription(listing);

    const acreageMatch = description.match(
      /(?:lot|property|parcel|site|land)?[^.\n]{0,40}?([\d,.]+)\s*(?:acres?|ac)\b/i
    );

    if (acreageMatch?.[1]) {
      const parsedAcres = Number(
        acreageMatch[1].replace(/,/g, "")
      );

      if (Number.isFinite(parsedAcres) && parsedAcres > 0) {
        acres = parsedAcres;
        squareFeet = parsedAcres * 43560;
      }
    }
  }

  if (!acres || !squareFeet) {
    const description = getDescription(listing);

    const lotSqftMatch = description.match(
      /(?:lot|parcel|site)[^.\n]{0,40}?([\d,]+)\s*(?:sq\.?\s*ft\.?|sqft|square\s*feet)/i
    );

    if (lotSqftMatch?.[1]) {
      const parsedSquareFeet = Number(
        lotSqftMatch[1].replace(/,/g, "")
      );

      if (
        Number.isFinite(parsedSquareFeet) &&
        parsedSquareFeet > 0
      ) {
        squareFeet = parsedSquareFeet;
        acres = parsedSquareFeet / 43560;
      }
    }
  }

  return {
    lotSizeSqft:
      squareFeet && Number.isFinite(squareFeet)
        ? Math.round(squareFeet)
        : null,

    lotSizeAcres:
      acres && Number.isFinite(acres)
        ? Number(acres.toFixed(4))
        : null,
  };
};

export const getDescription = (listing: any) =>
  text(
    listing?.description ||
      listing?.remarks ||
      listing?.publicRemarks ||
      listing?.public_remarks ||
      listing?.marketingRemarks ||
      listing?.marketing_remarks ||
      listing?.details?.description ||
      listing?.details?.remarks ||
      listing?.details?.publicRemarks ||
      listing?.raw?.description ||
      listing?.raw?.remarks ||
      listing?.raw?.publicRemarks ||
      listing?.raw?.public_remarks ||
      listing?.raw?.marketingRemarks ||
      listing?.raw?.marketing_remarks ||
      listing?.raw?.details?.description ||
      listing?.raw?.details?.remarks ||
      listing?.raw?.details?.publicRemarks ||
      ""
  );

const getListedAt = (listing: any, snapshot: any) =>
  listing?.listed_at ||
  listing?.listedAt ||
  listing?.listDate ||
  listing?.created_at ||
  snapshot?.created_at ||
  null;

export type RebuildListingRowsInput =
  | string
  | {
      city: string;
      listings: any[];
      createdAt?: string | null;
    };

export const rebuildListingRows = async (
  input: RebuildListingRowsInput = ""
) => {
  const directInput =
    typeof input === "object" && input !== null
      ? input
      : null;

  const TARGET_CITY = clean(
    directInput?.city || input || ""
  );

  let snapshots: any[] = [];
  let sourceMode: "direct" | "snapshot" = "snapshot";

  if (directInput) {
    sourceMode = "direct";

    if (!TARGET_CITY) {
      throw new Error(
        "Missing city for direct listing_rows rebuild."
      );
    }

    if (!Array.isArray(directInput.listings)) {
      throw new Error(
        `Direct listing_rows rebuild for ${TARGET_CITY} did not receive a listings array.`
      );
    }

    if (directInput.listings.length === 0) {
      throw new Error(
        `Direct listing_rows rebuild for ${TARGET_CITY} received zero listings. Existing rows were not changed.`
      );
    }

    snapshots = [
      {
        id: null,
        city: TARGET_CITY,
        search_key: TARGET_CITY,
        created_at: directInput.createdAt || null,
        listings: directInput.listings
      }
    ];

    console.log(
      `Using ${directInput.listings.length} listings supplied directly for ${TARGET_CITY}.`
    );
  } else {
    console.log("Fetching snapshots...");

    let snapshotsQuery = supabase
      .from("listing_snapshots")
      .select("id, city, search_key, created_at, listings")
      .order("created_at", { ascending: false });

    if (TARGET_CITY) {
      snapshotsQuery = snapshotsQuery.eq(
        "search_key",
        TARGET_CITY
      );
    }

    const snapshotLimit = TARGET_CITY ? 1 : 20;

    const {
      data: snapshotRows,
      error
    } = await snapshotsQuery.limit(snapshotLimit);

    if (error) {
      throw new Error(
        `Snapshot fetch failed: ${error.message}`
      );
    }

    snapshots = snapshotRows || [];
// stale-snapshot-guard-v1: never rebuild from old snapshot data
const newestSnapAt = snapshots[0]?.created_at ? new Date(snapshots[0].created_at).getTime() : 0;
if (!newestSnapAt || Date.now() - newestSnapAt > 48 * 3600 * 1000) {
  throw new Error(`Newest snapshot is from ${snapshots[0]?.created_at || "never"}. Refusing to rebuild from stale data; use the live refresh.`);
}

    console.log(
      `Snapshots found: ${snapshots.length}`
    );
  }

const { data: existingRows, error: existingError } = await supabase
  .from("listing_rows")
  .select("id, address, lat, lng, image_url, images");

  if (existingError) {
    console.error("Existing listing_rows fetch failed:", existingError);
    return;
  }

const existingRowsMap = new Map(
  (existingRows || []).map((row: any) => [
    String(row.id),
    {
      lat: numOrNull(row.lat),
      lng: numOrNull(row.lng),
      image_url: row.image_url,
      images: row.images || []
    }
  ])
);

const existingAddressImages = new Map(
  (existingRows || [])
    .filter(
      (row: any) =>
        row.address &&
        row.image_url
    )
    .map((row: any) => [
      clean(row.address),
      {
        image_url: row.image_url,
        images: row.images || []
      }
    ])
);

 const { data: boundaries } = await supabase
    .from("area_boundaries")
    .select("city, area_slug, polygon_geojson");

  function pointInPolygon(lng: number, lat: number, polygon: number[][]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

function getAreaFromPolygon(city: string, lat: number, lng: number): string | null {
    if (!lat || !lng || !boundaries) return null;
    const cityBoundaries = (boundaries as any[]).filter(b => b.city === city && b.polygon_geojson?.type === "Polygon");
    for (const b of cityBoundaries) {
      const polygon = b.polygon_geojson?.coordinates?.[0];
      if (!polygon) continue;
      if (pointInPolygon(lng, lat, polygon)) return b.area_slug;
    }
    return null;
  }

  const rowMap = new Map<string, any>();

  let lotSizeDebugCount = 0;
  let realLotFieldDebugCount = 0;
  for (const snapshot of snapshots || []) {
    if (!Array.isArray(snapshot.listings)) continue;

    for (const listing of snapshot.listings) {      if (realLotFieldDebugCount < 12) {
        const mergedDetails = {
          ...(listing?.raw?.details || {}),
          ...(listing?.details || {}),
        };

        const topLevelFields = Object.fromEntries(
          Object.entries(listing || {}).filter(([key]) =>
            /lot|land|acre|front|depth|parcel|site/i.test(key)
          )
        );

        const detailFields = Object.fromEntries(
          Object.entries(mergedDetails).filter(([key]) =>
            /lot|land|acre|front|depth|parcel|site/i.test(key)
          )
        );

        console.log("LOT FIELD INSPECTION", {
          id:
            listing?.mlsNumber ||
            listing?.mls_number ||
            listing?.id ||
            "",
          address: getNormalizedAddress(listing),
          topLevelFields,
          detailFields,
          topLevelKeys: Object.keys(listing || {}),
          detailKeys: Object.keys(mergedDetails),
        });

        realLotFieldDebugCount++;
      }

      const rawLotSize =
        listing?.lot_size ||
        listing?.lotSize ||
        listing?.details?.lotSize ||
        listing?.raw?.details?.lotSize ||
        null;

      if (rawLotSize && lotSizeDebugCount < 20) {
        console.log("LOT SIZE DEBUG", {
          id:
            listing?.mlsNumber ||
            listing?.mls_number ||
            listing?.id ||
            "",
          address: getNormalizedAddress(listing),
          value: rawLotSize,
          valueType: typeof rawLotSize,
          detailsKeys:
            listing?.details &&
            typeof listing.details === "object"
              ? Object.keys(listing.details).filter((key) =>
                  /lot|acre|land/i.test(key)
                )
              : [],
        });

        lotSizeDebugCount++;
      }

      const id = getId(listing);
      if (!id) continue;

      // Keep first version only because snapshots are newest-first.
      if (rowMap.has(id)) continue;

   const city = getCity(listing, snapshot) || snapshot.search_key || snapshot.city;
const rawCity = clean(city);


const normalized_city =
  PARKSVILLE_MARKET_CITIES.has(rawCity)
    ? "parksville"
    : DUNCAN_MARKET_CITIES.has(rawCity)
      ? "duncan"
      : COLUMBIA_VALLEY_MARKET_CITIES.has(rawCity)
        ? "columbia valley"
        : GULF_ISLAND_AREAS[rawCity]
          ? "gulf islands"
          : rawCity === "protection island"
            ? "nanaimo"
            : clean(rawCity);
      const normalized_type = normalizeType(listing);

const rowAddressForType = clean(getNormalizedAddress(listing));

let finalType = normalized_type;

if (isKnownTownhouse(listing, rowAddressForType)) {
  finalType = "townhouse";
}
     // Skip commercial completely
if (
  normalized_type === "commercial" ||
  normalized_type === "business"
) continue;







const freshLatForArea = getLat(listing);
const freshLngForArea = getLng(listing);

const polygonArea =
  freshLatForArea && freshLngForArea
    ? getAreaFromPolygon(normalized_city, freshLatForArea, freshLngForArea)
    : null;

// Prefer drawn polygons when available.
// This prevents building/complex names from becoming fake areas.
// parksville-mls-area-first-v1
// VIREB subareas are authoritative for the Parksville market.
const normalizedMlsArea =
  normalizeArea(listing, normalized_city);

let normalized_area =
  normalized_city === "parksville"
    ? normalizedMlsArea || polygonArea
    : polygonArea || normalizedMlsArea;

normalized_area = clean(normalized_area).replace(/-/g, " ");

// canonical-parksville-area-v2
// Remove Matrix's internal PQ prefix and normalize slash-separated names.
if (normalized_city === "parksville") {
  normalized_area = normalized_area
    .replace(/^pq\s+/i, "")
    .replace(/\//g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NELSON_AREA_MAP: Record<string, string> = {
  "unknown": "nelson city", "nelson": "nelson city",
  "north nelson to kokanee creek": "north shore",
  "kokanee creek to balfour": "balfour kokanee creek",
  "nelson west/south slocan": "west arm south slocan", "nelson west south slocan": "west arm south slocan",
  "nelson south/salmo rural": "salmo road south", "nelson south salmo rural": "salmo road south",
  "harrop/procter": "harrop procter", "harrop procter": "harrop procter",
};
if (normalized_city === "nelson") {
  normalized_area = NELSON_AREA_MAP[normalized_area] || normalized_area;
}
if (normalized_city === "duncan" && normalized_area === "unknown") {
  const sourceCityArea = AREA_ALIASES.duncan?.[clean(listing?.source_city)];

  if (sourceCityArea) {
    normalized_area = sourceCityArea;
  }
}

// gulf-islands-v1: each island is an area, by the name the listing was filed under (the national feed gives no area at all)
if (normalized_city === "gulf islands") normalized_area = GULF_ISLAND_AREAS[rawCity];
if (rawCity === "protection island") normalized_area = "protection island";

const rowAddress = clean(getNormalizedAddress(listing));

if (normalized_city === "duncan" && rowAddress.includes("boys rd")) {
  normalized_area = "east duncan";
}

if (normalized_city === "nanaimo") {
  // Exact address overrides - Nanaimo cleanup
  if (rowAddress === "3365 barrington rd") {
    normalized_area = "hammond bay";
  }

  if (rowAddress === "917 old victoria rd") {
    normalized_area = "south nanaimo";
  }

  if (rowAddress.includes("fuller st")) {
  normalized_area = "central nanaimo";
}

if (rowAddress.includes("highview terr")) {
  normalized_area = "south nanaimo";
}

if (rowAddress.includes("mcgirr rd")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("aurora way")) {
  normalized_area = "university district";
}

if (rowAddress.includes("promenade dr")) {
  normalized_area = "old city";
}

if (rowAddress.includes("cedar grove dr")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("york cres")) {
  normalized_area = "diver lake";
}

if (rowAddress.includes("manzanita pl")) {
  normalized_area = "departure bay";
}

if (rowAddress.includes("4724 uplands dr")) {
  normalized_area = "uplands";
}

if (rowAddress.includes("4728 uplands dr")) {
  normalized_area = "uplands";
}

if (rowAddress.includes("riley pl")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("coal town way")) {
  normalized_area = "south nanaimo";
}

if (rowAddress.includes("poets trail dr")) {
  normalized_area = "university district";
}

if (rowAddress.includes("220 townsite rd")) {
  normalized_area = "brechin hill";
}

if (rowAddress.includes("kennedy st")) {
  normalized_area = "old city";
}

if (rowAddress.includes("milton st")) {
  normalized_area = "old city";
}

if (rowAddress.includes("arbour cres")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("linley valley dr")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("bradley st")) {
  normalized_area = "central nanaimo";
}

  if (rowAddress.includes("clematis pl")) {
  normalized_area = "hammond bay";
}

if (rowAddress.includes("vanderneuk rd")) {
  normalized_area = "north nanaimo";
}

if (rowAddress.includes("metral dr")) {
  normalized_area = "pleasant valley";
}

if (rowAddress.includes("doumont rd")) {
  normalized_area = "pleasant valley";
}

 if (rowAddress.includes("1633 dufferin cres")) {
  normalized_area = "central nanaimo";
}

  // Building/street-level Nanaimo overrides
if (rowAddress.includes("barons rd")) {
  normalized_area = "uplands";
}

 if (rowAddress.includes("375 newcastle ave")) {
  normalized_area = "brechin hill";
}

if (rowAddress.includes("4474 wellington rd")) {
  normalized_area = "north nanaimo";
}
}
     const images = normalizeImages(listing).map((image: any) => {
  const rawUrl =
    typeof image === "string"
      ? image
      : image?.url ||
        image?.highRes ||
        image?.mediumRes ||
        image?.lowRes ||
        "";

  if (!rawUrl) return null;

  const normalizedUrl =
    rawUrl.startsWith("http://") ||
    rawUrl.startsWith("https://")
      ? rawUrl
      : `https://cdn.repliers.io${
          rawUrl.startsWith("/")
            ? rawUrl
            : `/${rawUrl}`
        }`;

  return {
    url: normalizedUrl,

    ...(image?.classification
      ? {
          classification: {
            imageOf: String(
              image.classification.imageOf || ""
            ).trim(),

            prediction:
              Number(
                image.classification.prediction
              ) || 0,
          },
        }
      : {}),
  };
}).filter(Boolean);

      const freshLat = getLat(listing);
      const freshLng = getLng(listing);

     const existingRow = existingRowsMap.get(id);

const lat = freshLat || existingRow?.lat || null;
const lng = freshLng || existingRow?.lng || null;

const addressKey = clean(getNormalizedAddress(listing));

const fallbackImages =
  existingAddressImages.get(addressKey);

const finalImages =
  images.length > 0
    ? images
    : fallbackImages?.images || [];

const firstFinalImage =
  finalImages[0];

const finalImageUrl =
  typeof firstFinalImage === "string"
    ? firstFinalImage
    : firstFinalImage?.url ||
      firstFinalImage?.highRes ||
      firstFinalImage?.mediumRes ||
      firstFinalImage?.lowRes ||
      fallbackImages?.image_url ||
      null;

const normalizedLotSize =
  getNormalizedLotSize(listing);

     rowMap.set(id, {
  id,
  mls_number: id,

  city: listing?.source_city || city,
  normalized_city,

        area:
          listing?.area ||
          listing?.subArea ||
          listing?.neighborhood ||
          listing?.community ||
          null,
        normalized_area,
        building_name: getBuildingName(listing),

        property_type:
          listing?.property_type ||
          listing?.propertyType ||
          listing?.type ||
          listing?.details?.propertyType ||
          null,
       normalized_type: finalType,

        price: numOrNull(listing?.price || listing?.listPrice),
        beds: /* beds-plus-v1 */ ((l: any) => { const up = Number(l?.details?.numBedrooms ?? l?.raw?.details?.numBedrooms); const dn = Number(l?.details?.numBedroomsPlus ?? l?.raw?.details?.numBedroomsPlus); const t = (Number.isFinite(up) ? up : 0) + (Number.isFinite(dn) ? dn : 0); return t > 0 ? t : null; })(listing) ?? intOrNull(
  listing?.beds ||
    listing?.bedrooms ||
    listing?.details?.numBedrooms ||
    listing?.details?.bedrooms ||
    listing?.raw?.details?.numBedrooms ||
    listing?.raw?.details?.bedrooms
),

baths: numOrNull(
  listing?.baths ||
    listing?.bathrooms ||
    listing?.details?.numBathrooms ||
    listing?.details?.bathrooms ||
    listing?.raw?.details?.numBathrooms ||
    listing?.raw?.details?.bathrooms
),

sqft: getSqft(listing),

year_built: getYearBuilt(listing),

lot_size_sqft:
  normalizedLotSize.lotSizeSqft,

lot_size_acres:
  normalizedLotSize.lotSizeAcres,

address: getNormalizedAddress(listing),

waterfront:
  ["y", "yes", "true", "ocean", "lake", "river", "creek"].some((term) =>
    String(
      listing?.details?.waterfront ||
        listing?.raw?.details?.waterfront ||
        listing?.details?.waterfrontType ||
        listing?.raw?.details?.waterfrontType ||
        ""
    )
      .toLowerCase()
      .includes(term)
  ),

waterfront_type: (() => {
  const isWaterfront = Boolean(
    listing?.details?.waterfront ||
      listing?.raw?.details?.waterfront ||
      listing?.waterfront
  );

  if (!isWaterfront) return null;
  // waterfront-field-v1: the MLS Waterfront checkbox only (lib/waterfrontKind.ts)
  return waterfrontKind(
    [listing?.details?.waterfrontType, listing?.raw?.details?.waterfrontType, listing?.details?.waterfront, listing?.raw?.details?.waterfront].filter(Boolean).join(" ")
  );
})(),

ocean_view:
  String(
    listing?.details?.viewType ||
    listing?.raw?.details?.viewType ||
    ""
  )
    .toLowerCase()
    .includes("ocean"),

view_type:
  listing?.details?.viewType ||
  listing?.raw?.details?.viewType ||
  null,

status: "A",

image_url: finalImageUrl,
images: finalImages,

video_url: (() => {
  const value = String(
    listing?.details?.virtualTourUrl ||
    listing?.details?.alternateURLVideoLink ||
    listing?.raw?.details?.virtualTourUrl ||
    listing?.raw?.details?.alternateURLVideoLink ||
    ""
  ).trim();

  return /^https?:\/\//i.test(value) ? value : null;
})(),

        description: getDescription(listing),

        listing_brokerage: String(
          listing?.office?.brokerageName ||
          listing?.office?.name ||
          listing?.office?.officeName ||
          listing?.office?.brokerage ||
          listing?.agents?.brokerage?.name ||
          (
            Array.isArray(listing?.agents)
              ? listing.agents[0]?.brokerage?.name
              : ""
          ) ||
          ""
        ).trim() || null,

        realtor_ca_url: (() => {
          const value = String(
            listing?.details?.moreInformationLink ||
            listing?.raw?.details?.moreInformationLink ||
            listing?.moreInformationLink ||
            ""
          ).trim();

          if (!value) return null;

          return /^https?:\/\//i.test(value)
            ? value
            : `https://${value.replace(/^\/+/, "")}`;
        })(),

        listed_at: getListedAt(listing, snapshot),

        lat,
        lng
      });
    }
  }

const rawRows = [...rowMap.values()];

// Final dedupe by normalized address
const addressMap = new Map<string, any>();

for (const row of rawRows) {
  const key = clean(row.address);

  if (!key) continue;

  const existing = addressMap.get(key);

  // First version wins
  if (!existing) {
    addressMap.set(key, row);
    continue;
  }

  // Prefer rows that actually have an MLS number
  const existingHasMls = !!existing.id;
  const rowHasMls = !!row.id;

  if (rowHasMls && !existingHasMls) {
    addressMap.set(key, row);
    continue;
  }

  // Otherwise prefer newer / larger numeric ID
  if (Number(row.id || 0) > Number(existing.id || 0)) {
    addressMap.set(key, row);
  }
}

const rows = [...addressMap.values()];
  console.log("Rows normalized:", rows.length);
const uniqueRows = Array.from(
  new Map(rows.map((row) => [row.id, row])).values()
);

console.log("Rows after dedupe:", uniqueRows.length);
console.log("SAMPLE ROW", {
  id: rows[0]?.id,
  city: rows[0]?.normalized_city,
  area: rows[0]?.normalized_area,
  type: rows[0]?.normalized_type,
  price: rows[0]?.price,
  address: rows[0]?.address
});

  const typeCounts: Record<string, number> = {};
  const areaCounts: Record<string, number> = {};
  let missingCoords = 0;
  let missingImages = 0;

  for (const row of rows) {
    typeCounts[row.normalized_type] = (typeCounts[row.normalized_type] || 0) + 1;
    areaCounts[row.normalized_area] = (areaCounts[row.normalized_area] || 0) + 1;

    if (!row.lat || !row.lng) missingCoords++;
    if (!row.image_url) missingImages++;
  }

  console.log("Type counts:", typeCounts);
  console.log(
    "All area counts:",
    Object.entries(areaCounts).sort((a, b) => b[1] - a[1])
  );
  console.log("Missing coords:", missingCoords);
  console.log("Missing images:", missingImages);

if ((directInput as any)?.dryRun) return { ok: true, rows: uniqueRows } as any; // checks only: nothing is saved

const BATCH = 50;

const cleanupCity = String(
  rows[0]?.normalized_city || TARGET_CITY || ""
)
  .trim()
  .toLowerCase();

if (!cleanupCity) {
  throw new Error(
    "Could not determine cleanup city. Rebuild stopped before changing listing_rows."
  );
}

if (uniqueRows.length === 0) {
  throw new Error(
    `No normalized rows were created for ${cleanupCity}. Existing listings were not changed.`
  );
}

console.log(
  `Upserting complete active inventory for ${cleanupCity} before deactivating missing listings...`
);

const runStartedAt = new Date().toISOString();
for (let i = 0; i < uniqueRows.length; i += BATCH) {
  const batch = uniqueRows
  .slice(i, i + BATCH)
  .map((row) => ({
    ...row, status: "A", last_seen_at: runStartedAt }));

 const { error: upsertError } = await supabase
  .from("listing_rows")
.upsert(batch, { onConflict: "id", ignoreDuplicates: false });
if (upsertError) {
  console.error("Batch failed:", upsertError);

  throw new Error(
    `listing_rows batch upsert failed: ${upsertError.message}`
  );
}

console.log(
  `Upserted ${Math.min(i + batch.length, uniqueRows.length)} / ${uniqueRows.length}`
);
}

console.log("Done.");
// last-seen-cleanup-v1: stamp-based, covers every town in the fetch group
const cleanupCities = Array.from(new Set([cleanupCity, TARGET_CITY, ...uniqueRows.map((row) => clean(row.normalized_city)), ...(((directInput as any)?.extraCleanupCities) || []).map((c: any) => clean(c))].filter(Boolean)));
// town-scoped-cleanup-v1: only switch off listings in the towns this run actually fetched
const cleanupTowns = Array.from(new Set([TARGET_CITY, ...uniqueRows.map((row: any) => String(row.city || "")), ...(((directInput as any)?.extraCleanupCities) || [])].flatMap((t: any) => [clean(t), String(t || "").trim(), String(t || "").trim().toLowerCase()]).filter(Boolean)));// cleanup-guard-v1: grace period + shrink check so a short feed can't wipe listings
const graceCutoff = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
const { count: activeNow } = await supabase
  .from("listing_rows")
  .select("id", { count: "exact", head: true })
  .in("normalized_city", cleanupCities)
  .in("city", cleanupTowns)
  .eq("status", "A");
const skipCleanup = (activeNow ?? 0) > 50 && uniqueRows.length < (activeNow ?? 0) * 0.85;
if (skipCleanup) console.warn(`Cleanup SKIPPED: feed returned ${uniqueRows.length} of ${activeNow} active (<85%). Possible partial fetch.`);
const { count: deactivated, error: cleanupError } = skipCleanup ? ({ count: 0, error: null } as any) : await supabase
  .from("listing_rows")
  .update({ status: "inactive" }, { count: "exact" })
  .in("normalized_city", cleanupCities)
  .in("city", cleanupTowns)
  .eq("status", "A")
  .or(`last_seen_at.is.null,last_seen_at.lt."${graceCutoff}"`);
if (cleanupError) {
  throw new Error(`Post-cleanup failed: ${cleanupError.message}`);
}
console.log(`Deactivated ${deactivated ?? 0} listings no longer in the feed, towns: ${cleanupTowns.join(", ")}`);
return {
  ok: true,
  city: cleanupCity,
  sourceMode,
  snapshotsFound:
    sourceMode === "snapshot" ? snapshots.length : 0,
  rowsNormalized: rows.length,
  rowsUpserted: uniqueRows.length,
  missingCoords,
  missingImages,
  typeCounts,
  areaCounts
};
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  rebuildListingRows(process.argv[2] || "")
    .then((result) => {
      console.log("Rebuild result:", result);
    })
    .catch((error) => {
      console.error("Rebuild failed:", error);
      process.exitCode = 1;
    });
}
