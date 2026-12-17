// hospitality-bc-v1: BC motels, hotels, lodges and resorts for sale, from the Repliers commercial feed.
// Interior boards file these as propertyType "Hospitality" (alongside restaurants and pubs); other boards file them as
// "Business" with businessType "Accommodation"/"Resort". We pull both, then keep the ones that are really accommodation.

export type StayListing = {
  mls: string;
  price: number;
  city: string;
  street: string;
  kind: "Motel" | "Hotel" | "Lodge & resort" | "B&B & guest ranch" | "Campground & RV";
  name: string;
  units: number | null;
  photo: string;
  photos: string[];
  blurb: string;
  description: string;
  listed: string;
  lat: number | null;
  lng: number | null;
  brokerage: string;
};

const ACCOM = /\b(motels?|hotels?|inns?|lodges?|resorts?|guest ?ranch|guest ?house|bed (?:and|&) breakfast|b ?& ?b|chalets|cabins|campgrounds?|rv (?:park|resort|community)|hostel|accommodation)\b/i;
const FOOD_ONLY = /\b(restaurant|pizza|pizzeria|pub|bistro|deli|cafe|café|coffee|nightclub|bar and grill|franchise|liquor|spa|salon|cabinet|millwork|dry cleaning|florist|boutique)\b/i;
const STAY_WORD = /\b(motels?|hotels?|inns?|lodges?|resorts?|guest ?ranch|chalets|cabins|rooms|units|suites|campground|rv)\b/i;

function kindOf(t: string, biz: string): StayListing["kind"] {
  if (/\bmotels?\b/i.test(t)) return "Motel";
  if (/\b(hotels?|inns?)\b/i.test(t)) return "Hotel";
  if (/\b(campgrounds?|rv (?:park|resort|community|sites?|lots?))\b/i.test(t) && !/\b(lodge|resort|motel|hotel)\b/i.test(t.slice(0, 160))) return "Campground & RV";
  if (/\b(bed (?:and|&) breakfast|b ?& ?b|guest ?house|guest ?ranch|manor)\b/i.test(t)) return "B&B & guest ranch";
  if (/\b(lodges?|resorts?|chalets|cabins|retreat)\b/i.test(t) || /resort/i.test(biz)) return "Lodge & resort";
  return "Lodge & resort";
}

const NAME_RX = /\b((?:the\s+)?(?:[A-Z][\w'’&-]*\s+){0,4}(?:Motel|Hotel|Inn|Lodge|Resort|Chalets|Ranch|Manor|Villa|Retreat|Cabins|Campground))\b/;
function nameOf(t: string, kind: string, city: string) {
  const m = NAME_RX.exec(t);
  if (m) {
    const n = m[1].replace(/^the\s+/i, "").trim();
    if (n.split(/\s+/).length >= 2 && !/^(This|Our|A|An|Established|Turn-?key|Rare|Excellent|Opportunity|Investment|Unique|Profitable|Well|Fully|Prime|Two|Three|Main|Historic|Iconic|Landmark|Beautiful|Charming|Your|New|Existing)\b/i.test(n)) return n;
  }
  const label = kind === "Lodge & resort" ? "Lodge" : kind === "B&B & guest ranch" ? "Guest property" : kind === "Campground & RV" ? "Campground" : kind;
  return `${label} in ${city || "BC"}`;
}

const unitsOf = (t: string) => {
  const m = /\b(\d{1,3})[\s-]?(?:unit|room|suite|cabin|guest room|rental unit)s?\b/i.exec(t);
  const n = m ? Number(m[1]) : 0;
  return n >= 2 && n <= 400 ? n : null;
};

const img = (u: unknown) => {
  const v = String(u || "").trim();
  if (!v) return "";
  if (/^https?:\/\//.test(v)) return v;
  return "https://cdn.repliers.io/" + v.replace(/^\/+/, "");
};

const tidy = (s: unknown) => String(s || "").replace(/\s+/g, " ").replace(/\(id:\d+\)\s*$/i, "").trim();

let memo: { exp: number; rows: StayListing[] } | null = null;

export async function bcStayListings(): Promise<StayListing[]> {
  if (memo && memo.exp > Date.now()) return memo.rows;
  const key = import.meta.env.REPLIERS_API_KEY;
  const base = import.meta.env.REPLIERS_BASE_URL || "https://api.repliers.io";
  if (!key) return [];
  const raw: any[] = [];
  for (const pt of ["Hospitality", "Business"]) {
    for (let page = 1; page <= 15; page++) {
      const u = new URL(base + "/listings");
      const q: Record<string, string> = { status: "A", class: "commercial", state: "British Columbia", propertyType: pt, resultsPerPage: "100", pageNum: String(page) };
      for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
      try {
        const r = await fetch(u, { headers: { "REPLIERS-API-KEY": key } });
        if (!r.ok) break;
        const j: any = await r.json();
        raw.push(...(j.listings || []));
        if (page >= Number(j.numPages || 1)) break;
      } catch { break; }
    }
  }
  const seen = new Set<string>();
  const rows: StayListing[] = [];
  for (const l of raw) {
    const mls = String(l.mlsNumber || "");
    if (!mls || seen.has(mls)) continue;
    const t = tidy(l.details?.description);
    const biz = `${l.details?.businessType || ""} ${l.details?.businessSubType || ""}`;
    const city = tidy(l.address?.city);
    const price = Number(l.listPrice || 0);
    if (!t || price < 100000) continue; // drops "for lease" rates and business-only token prices
    if (/out of province/i.test(city) || String(l.address?.state || "") !== "British Columbia") continue;
    if (/\bfor lease\b|\blease rate\b/i.test(t)) continue;
    const accomBiz = /accommodation|resort/i.test(biz);
    const accomText = ACCOM.test(t);
    if (!accomBiz && !accomText) continue;
    // a restaurant/pub/etc. that only mentions a hotel nearby is not a stay; keep it only if lodging words lead the description
    if (!accomBiz && FOOD_ONLY.test(t.slice(0, 220)) && !/\b(motel|hotel|lodge|inn|resort|rooms|units)\b/i.test(t.slice(0, 220))) continue;
    if (!STAY_WORD.test(t) && !accomBiz) continue;
    seen.add(mls);
    const kind = kindOf(t, biz);
    const photos = (Array.isArray(l.images) ? l.images : []).map(img).filter(Boolean).slice(0, 12);
    rows.push({
      mls, price, city,
      street: tidy([l.address?.streetNumber, l.address?.streetName, l.address?.streetSuffix && l.address.streetSuffix !== "Other" ? l.address.streetSuffix : ""].filter(Boolean).join(" ")),
      kind,
      name: nameOf(t, kind, city),
      units: unitsOf(t),
      photo: photos[0] || "",
      photos,
      blurb: t.length > 190 ? t.slice(0, 187).replace(/\s+\S*$/, "") + "…" : t,
      description: t,
      listed: String(l.listDate || "").slice(0, 10),
      lat: Number(l.map?.latitude) || null,
      lng: Number(l.map?.longitude) || null,
      brokerage: tidy(l.office?.brokerageName),
    });
  }
  rows.sort((a, b) => (b.listed || "").localeCompare(a.listed || ""));
  memo = { exp: Date.now() + 3 * 3600_000, rows };
  return rows;
}

/* formatting + photo sizing helpers (kept here, out of the .astro frontmatter) */
export function money(n: number): string {
  if (n >= 1e6) return "$" + String(Math.round(n / 1e4) / 100) + "M";
  return "$" + Math.round(n / 1e3) + "K";
}
export const fullPrice = (n: number) => "$" + n.toLocaleString("en-CA");
const REPLIERS_CDN = /^https:\/\/cdn\.repliers\.io\//;
const withClass = (u: string, c: string) => u + (u.includes("?") ? "&" : "?") + "class=" + c;
export function cardPhoto(u: string, dev: boolean): string {
  if (!u) return "";
  if (dev || !REPLIERS_CDN.test(u)) return withClass(u, "medium");
  return "/.netlify/images?url=" + encodeURIComponent(u) + "&w=640&h=427&fit=cover&fm=webp&q=70";
}
export function bigPhoto(u: string, dev: boolean): string {
  if (!u) return "";
  if (dev || !REPLIERS_CDN.test(u)) return withClass(u, "large");
  return "/.netlify/images?url=" + encodeURIComponent(u) + "&w=1400&fm=webp&q=78";
}
