// listing-details-v1: everything we hold for a listing, grouped for display.
// Used by the listing page (/[city]/listing/[id]) and /api/listing-detail (the listing modal), so both show the same facts.

const toNum = (v: any) => { const n = Number(String(v ?? "").replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? n : 0; };
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
const titleCase = (v: string) => String(v || "").replace(/[-_]+/g, " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()).trim();

// Property tax sits in different places depending on the board (same search as the site chat bot).
export const findTax = (r: any): { annual: number; year: any } | null => {
  if (!r) return null;
  if (r.taxes && typeof r.taxes === "object" && toNum(r.taxes.annualAmount) > 0) return { annual: toNum(r.taxes.annualAmount), year: r.taxes.assessmentYear || null };
  let hit: any = null;
  const walk = (o: any, depth: number) => {
    if (hit || !o || typeof o !== "object" || depth > 5) return;
    for (const [k, v] of Object.entries(o)) {
      if (hit) return;
      if (/tax/i.test(k) && !/exempt|incl|gst|pst|transfer|roll|id$|number|num$|no$|folio|pid|account|assess/i.test(k)) { // tax-sanity-v1: never a roll or ID number
        if (typeof v === "number" || (typeof v === "string" && /^\$?[\d,.]+$/.test(v.trim()))) { const n = toNum(v); if (n > 50 && n < 200000) { hit = { annual: n, year: (o as any).taxYear || (o as any).assessmentYear || null }; return; } }
        if (v && typeof v === "object" && toNum((v as any).annualAmount) > 0) { hit = { annual: toNum((v as any).annualAmount), year: (v as any).assessmentYear || null }; return; }
      }
      if (v && typeof v === "object") walk(v, depth + 1);
    }
  };
  walk(r, 0);
  return hit;
};

const scalarText = (v: any): string => {
  if (v === true) return "Yes";
  if (v === false || v == null) return "";
  if (typeof v === "number") return v ? v.toLocaleString("en-CA") : "";
  const t = String(v).replace(/\s+/g, " ").trim();
  return /^(n\/a|na|null|undefined|-|0|none specified|unknown|other)$/i.test(t) ? "" : t.slice(0, 240);
};

const SKIP_KEYS = new Set(["description", "publicRemarks", "remarks", "numBedrooms", "numBedroomsPlus", "numBathrooms", "numBathroomsPlus", "sqft", "squareFeet", "yearBuilt", "propertyType", "transactionType", "moreInformationLink", "dom", "daysOnMarket", "area", "subArea", "fees", "style", "rooms", "taxes"]);
const SKIP_RE = /(^id$|Id$|mls|board|agent|office|brokerage|phone|email|url$|link|timestamp|date$|Date$|^source|status|^class$|latitude|longitude|^lat$|^lng$|^lon$|virtualTour|hoa|measurement)/i; // hoa fee = the strata fee, already in Details
const GENERIC = /^(features?|type|description|details|other)$/i;
const labelFor = (k: string) => {
  const t = k.replace(/\d+$/, "").replace(/^num([A-Z])/, "$1").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase().replace(/ammenit/g, "amenit").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const GROUPS: [string, RegExp][] = [
  ["Interior", /heat|air|cool|fireplace|floor|basement|kitchen|laundry|appliance|interior|bath|bed|room|stor(e)?y|level|ceiling|window|inclusion|extras/i],
  ["Exterior & parking", /exterior|roof|foundation|garage|parking|driveway|deck|patio|balcon|pool|fenc|view|water ?front|construction|siding|outdoor|yard/i],
  ["Utilities", /sewer|water|electric|gas|utilit|hydro|internet|septic|well|fuel/i],
  ["Lot & land", /lot|acre|frontage|depth|width|zoning|legal|topograph|land|irregular/i],
];
const GROUP_ORDER = ["Interior", "Exterior & parking", "Building & strata", "Lot & land", "Utilities", "Nearby", "Other details"];
const GROUP_PREFIX: Record<string, string> = { "Lot & land": "Lot", "Building & strata": "Building", Nearby: "Nearby" };

export type ListingDetails = {
  keyFacts: { label: string; value: string }[];
  featureGroups: { title: string; rows: { label: string; value: string }[] }[];
  roomLevels: { level: string; rooms: { name: string; size: string; feats: string }[] }[];
  tax: { annual: number; year: any } | null;
  strataFee: number;
  price: number;
  isActive: boolean;
  lat: number;
  lng: number;
  city: string;
  brokerage: string;
  videoUrl: string;
  areaLabel: string;
  highlights: string[];
};

export function buildListingDetails(listing: any, rooms: any[] = []): ListingDetails {
  const raw: any = listing?.raw || {};
  const status = String(listing?.status || "").toUpperCase();
  const isActive = status === "A" || status === "I";
  const price = toNum(listing?.price);
  const type = String(listing?.normalized_type || listing?.property_type || "house").toLowerCase();

  const tax = findTax(raw);
  const strataFee = (() => {
    const f = raw?.condominium?.fees;
    if (!f) return 0;
    if (typeof f !== "object") return toNum(f);
    return toNum(f.maintenance ?? f.monthly ?? f.amount ?? Object.values(f).find((v) => toNum(v) > 0));
  })();
  const listedTime = Date.parse(String(listing?.listed_at || raw?.listDate || ""));
  const daysOnMarket = Number.isFinite(listedTime) ? Math.max(0, Math.floor((Date.now() - listedTime) / 86400000)) : null;
  const lotSqft = toNum(listing?.lot_size_sqft) || Math.round(toNum(listing?.lot_size_acres) * 43560);
  const lotText = !lotSqft ? "" : lotSqft > 10890 ? `${(lotSqft / 43560).toLocaleString("en-CA", { maximumFractionDigits: 2 })} acres` : `${lotSqft.toLocaleString("en-CA")} sq ft`;
  const sqft = toNum(listing?.sqft);
  const areaLabel = scalarText(titleCase(String(listing?.normalized_area || "").replace(/^(se|sw|ne|nw|pq|na|sk|co|pa|vi|cr|cv|du|isl|gi)\s+/i, "")));
  const style = scalarText(raw?.details?.style);

  // Most-asked first: beds, baths, size, then type and the money facts.
  const keyFacts = [
    { label: "Bedrooms", value: listing?.beds ? String(listing.beds) : "" },
    { label: "Bathrooms", value: listing?.baths ? String(listing.baths) : "" },
    { label: "Living area", value: sqft ? `${sqft.toLocaleString("en-CA")} sq ft` : "" },
    { label: "Lot", value: lotText },
    { label: "Type", value: titleCase(type) },
    { label: "Style", value: style.toLowerCase() === titleCase(type).toLowerCase() ? "" : style },
    { label: "Year built", value: listing?.year_built ? String(listing.year_built) : "" },
    { label: "Property tax", value: tax ? `${money0(tax.annual)}${tax.year ? ` (${tax.year})` : ""}` : "" },
    { label: "Strata fee", value: strataFee ? `${money0(strataFee)}/month` : "" },
    { label: "Price per sq ft", value: sqft && price ? money0(price / sqft) : "" },
    { label: "Neighbourhood", value: areaLabel },
    { label: "Days on market", value: isActive && daysOnMarket != null ? String(daysOnMarket) : "" },
    { label: "MLS®", value: String(listing?.mls_number || "") },
  ].filter((f) => f.value);

  // Every other detail the board sends, grouped. Empty, "Unknown" and internal fields are skipped.
  const groupRows = new Map<string, Map<string, Set<string>>>();
  const addRow = (group: string, label: string, value: string) => {
    if (!value) return;
    if (GENERIC.test(label) && GROUP_PREFIX[group]) label = `${GROUP_PREFIX[group]} ${label.toLowerCase()}`;
    if (!groupRows.has(group)) groupRows.set(group, new Map());
    const g = groupRows.get(group)!;
    if (!g.has(label)) g.set(label, new Set());
    for (const part of value.split(/\s*,\s*/)) if (scalarText(part)) g.get(label)!.add(part);
  };
  const pickGroup = (fixed: string, label: string) => fixed || GROUPS.find(([, re]) => re.test(label))?.[0] || "Other details";
  const collect = (obj: any, fixed: string, depth = 0) => {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      if (SKIP_KEYS.has(k) || SKIP_RE.test(k)) continue;
      if (Array.isArray(v)) {
        const parts = v.filter((x) => x == null || typeof x !== "object").map(scalarText).filter(Boolean);
        if (parts.length) { const label = labelFor(k); addRow(pickGroup(fixed, label), label, parts.join(", ")); }
      } else if (v && typeof v === "object") {
        if (depth < 1) collect(v, fixed, depth + 1);
      } else {
        const label = labelFor(k);
        addRow(pickGroup(fixed, label), label, scalarText(v));
      }
    }
  };
  collect(raw?.details, "");
  collect(raw?.lot, "Lot & land");
  collect(raw?.condominium, "Building & strata");
  collect(raw?.nearby, "Nearby");
  const featureGroups = GROUP_ORDER.filter((g) => groupRows.get(g)?.size).map((title) => ({
    title,
    rows: [...groupRows.get(title)!.entries()].filter(([, vals]) => vals.size).map(([label, vals]) => ({ label, value: [...vals].join(", ") })),
  })).filter((g) => g.rows.length);

  // Rooms: our table first, the board's copy as a fallback; grouped by floor.
  const roomSource: any[] = rooms?.length ? rooms : Array.isArray(raw?.rooms) ? raw.rooms : [];
  const byLevel = new Map<string, { name: string; size: string; feats: string }[]>();
  for (const r of roomSource) {
    const name = scalarText(r.label || r.room_label || r.room_type || r.description);
    if (!name) continue;
    const size = scalarText(r.dimensions || r.size) || [scalarText(r.length), scalarText(r.width)].filter(Boolean).join(" × ");
    const feats = [r.features, r.features2, r.features3].flat().map(scalarText).filter(Boolean).join(", ");
    const level = titleCase(scalarText(r.level)) || "Other";
    if (!byLevel.has(level)) byLevel.set(level, []);
    byLevel.get(level)!.push({ name, size, feats });
  }
  const roomLevels = [...byLevel.entries()].map(([level, list]) => ({ level, rooms: list }));

  // Standout features found in the description (same wording as the brochure's highlights)
  const desc = String(listing?.description || raw?.details?.description || "").replace(/<[^>]*>/g, " ");
  const zoning = (desc.match(/\b([A-Z]{1,3}-?[A-Z0-9]{1,4})\s+zon/) || [])[1];
  const highlights = [
    /separate entrance|in-law|\bsuite\b|mortgage helper/i.test(desc) && "Suite potential",
    /garage/i.test(desc) && (/heated[^.]{0,30}garage/i.test(desc) ? "Heated garage" : /double|two.car|2.car/i.test(desc) ? "Double garage" : "Garage"),
    /deck|patio/i.test(desc) && (/view/i.test(desc) ? "Deck with views" : "Deck or patio"),
    !/deck/i.test(desc) && /\bviews?\b/i.test(desc) && "Views",
    /hot tub|jacuzzi/i.test(desc) && "Hot tub",
    /fireplace|wood stove/i.test(desc) && "Fireplace",
    /ski.in|ski.out|ski hill|ski resort/i.test(desc) && "Close to the ski hill",
    /* waterfront-field-v1: MLS only, never the ad copy */ /^(true|yes|y)$/i.test(String(listing?.waterfront ?? "")) && ({ oceanfront: "Oceanfront", lakefront: "Lakefront", riverfront: "Riverfront" }[String(listing?.waterfront_type || "").toLowerCase()] || "Waterfront"),
    /fenced/i.test(desc) && "Fenced yard",
    /shed|workshop|\bshop\b/i.test(desc) && "Shed or workshop",
    /renovat|updated|new roof|new windows/i.test(desc) && "Updated",
    /\bev charg|solar|heat pump/i.test(desc) && "Energy upgrades",
    zoning && `Zoned ${zoning}`,
  ].filter(Boolean) as string[];

  return {
    highlights,
    keyFacts, featureGroups, roomLevels, tax, strataFee, price, isActive,
    lat: toNum(listing?.lat || raw?.map?.latitude || raw?.map?.lat),
    lng: toNum(listing?.lng || raw?.map?.longitude || raw?.map?.lng || raw?.map?.lon),
    city: String(listing?.normalized_city || "").toLowerCase().replace(/\s+/g, "-"),
    brokerage: String(listing?.listing_brokerage || raw?.office?.brokerageName || "").trim(),
    videoUrl: /^https?:\/\//i.test(String(listing?.video_url || "")) ? String(listing.video_url) : "",
    areaLabel,
  };
}
