// area-facts-v1: photo, "N houses from $X" for the main home types, and new-listing count for each "Explore by area" card on the city home page.
import { collectionPhotoUrl, collectionSized } from "./collections";
import { looksLikeLand, notReallyMobile } from "./listingKind";

export type AreaFacts = { img?: string; img2?: string; mix: { n: number; one: string; many: string; from: number; img?: string; img2?: string }[]; fresh: number };

export const FRACTION = /fraction|quarter[- ]?(share|ownership|interest)|shared ownership|co-?ownership|time ?share|interval ownership|\b1\s*\/\s*\d{1,2}(th)?\s*(share|ownership|interest)|\bshare [a-h]\b/i;

/** Same key the page script makes from a card's title ("Pq " prefixes are never shown). */
export const areaFactsKey = (name: unknown) =>
  String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^pq-/, "");

const inRing = (x: number, y: number, ring: any[]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

export const inBoundary = (geojson: any, lat: number, lng: number) => {
  const g = geojson?.type === "Feature" ? geojson.geometry : geojson;
  if (!g || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.some((p: any[]) => p.some((r) => inRing(lng, lat, r)));
};

const kind = (row: any): [string, string] => {
  // a share is a small price; a full-price home that only mentions one in its remarks keeps its own type
  if (Number(row?.price || 0) < 500000 && FRACTION.test(String(row?.description || ""))) return ["shared-ownership unit", "shared-ownership units"];
  const t = String(row?.normalized_type || row?.property_type || "").toLowerCase();
  if (/mobile|manufactured/.test(t)) return notReallyMobile(row?.mls_number, row?.address) ? ["other", "other"] : ["mobile home", "mobile homes"]; // still in the area total
  if (/town/.test(t)) return ["townhome", "townhomes"];
  if (/condo|apart|strata/.test(t)) return ["condo", "condos"];
  if (/land|lot|acre/.test(t)) return ["lot", "lots"];
  if (/duplex|plex|multi/.test(t)) return ["multi-family", "multi-family"];
  if (/house|home|single|detached|residential/.test(t)) return ["house", "houses"];
  return ["other", "other"];
};

/** The area page's ?type= value for each tag; tags not listed here have no filter to link to. */
export const TYPE_PARAM: Record<string, string> = { house: "house", condo: "condo", townhome: "townhouse", "mobile home": "mobile", lot: "land", "multi-family": "multi-family" };

const photoOf = (row: any) => {
  const v = String(row?.image_url || "").trim();
  return !v || /placehold\.co/i.test(v) ? "" : collectionPhotoUrl(v);
};

/** Same rules as the listing counts: no commercial or leases, no junk prices, one row per MLS number. */
export function countable(all: any[]): any[] {
  const seen = new Set<string>();
  return all.filter((r) => {
    if (/\b(commercial|business|lease|industrial|office|retail)\b/i.test(`${r?.normalized_type || ""} ${r?.property_type || ""}`)) return false;
    const price = Number(r?.price || 0);
    if (price > 0 && price < 50000) return false;
    const mls = String(r?.mls_number || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (mls && seen.has(mls)) return false;
    if (mls) seen.add(mls);
    return true;
  });
}

export function areaFacts(all: any[], { max = 4, w = 200, h = 180, typePhotos = false } = {}): AreaFacts {
  const rows = countable(all);

  // counted the way the search counts them: a "house" that is really a lot is only a lot; any other type that reads as a lot is found under both
  const groups = new Map<string, { names: [string, string]; rows: any[] }>();
  const put = (names: [string, string], r: any) => { const g = groups.get(names[0]) || { names, rows: [] }; g.rows.push(r); groups.set(names[0], g); };
  for (const r of rows) {
    const names = kind(r);
    const lot = names[0] !== "lot" && !/^shared/.test(names[0]) && looksLikeLand(r?.normalized_type, r?.property_type, r?.address, r?.description);
    if (!(lot && names[0] === "house")) put(names, r);
    if (lot) put(["lot", "lots"], r);
  }
  const median = (g: any[]) => { const p = g.map((r) => Number(r.price)).filter((x) => x > 0).sort((a, b) => a - b); return p[Math.floor(p.length / 2)] || 0; };
  const byCount = [...groups.values()].filter((g) => g.names[0] !== "other").sort((a, b) => b.rows.length - a.rows.length);

  // area-nomoire-v1: ask for the photo at the size it's shown (and 2x for sharp screens). Shrinking a big photo in the
  // browser is what makes siding and railings shimmer.
  const sized = (raw: string, k: number) => (raw ? collectionSized(raw, w * k, h * k).replace("class=medium", "class=small") : undefined);
  // a mid-priced home from the group
  const typical = (g: any[]) => { const med = median(g); return photoOf(g.filter(photoOf).sort((a, b) => Math.abs(Number(a.price) - med) - Math.abs(Number(b.price) - med))[0]); };

  const mix = byCount.slice(0, max).map((g) => {
    const med = median(g.rows);
    // a shared-ownership unit that doesn't say so in its remarks would drag "from" way down; skip prices far below the rest
    const floor = g.rows.length >= 3 && !/^(lot|shared)/.test(g.names[0]) ? med * 0.25 : 0;
    const prices = g.rows.map((r) => Number(r.price)).filter((x) => x > 0 && x >= floor);
    return { n: g.rows.length, one: g.names[0], many: g.names[1], from: prices.length ? Math.min(...prices) : 0, ...(typePhotos ? { img: sized(typical(g.rows), 1), img2: sized(typical(g.rows), 2) } : {}) };
  });

  const weekAgo = Date.now() - 7 * 864e5;
  const fresh = rows.filter((r) => (Date.parse(r?.listed_at || "") || 0) > weekAgo).length;

  // the photo: a mid-priced home of the area's most common type (not bare land, a shared unit or multi-family when there's a choice: those often lead with site plans)
  const homes = byCount.filter((g) => !/^(lot|shared|multi)/.test(g.names[0]));
  const pool = [...homes, ...byCount].find((g) => g.rows.some(photoOf));
  const raw = pool ? typical(pool.rows) : "";
  return { img: sized(raw, 1), img2: sized(raw, 2), mix, fresh };
}
