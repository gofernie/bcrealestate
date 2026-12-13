// buildings-admin-v1: building pages live in the `buildings` table; src/data/buildings.ts is only a fallback
// (and the seed for the "Import starter buildings" button) until the migration has run.
import { buildings as staticBuildings, type Building } from "../data/buildings";

export type BuildingFull = Building & { id?: string; siteId?: string | null; myTake?: string; status?: string; answers?: any };

export const slugify = (v: unknown) =>
  String(v || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

const titleCase = (v: unknown) => String(v || "").toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

export function rowToBuilding(r: any): BuildingFull {
  return {
    id: r.id,
    siteId: r.site_id || null,
    slug: r.slug,
    name: r.name,
    city: r.city,
    cityLabel: r.city_label || titleCase(String(r.city || "").replace(/-/g, " ")),
    streetNumber: String(r.street_number || ""),
    streetWord: String(r.street_word || "").toLowerCase(),
    address: r.address,
    cmaPrefix: r.cma_prefix || undefined,
    kind: r.kind === "townhouse" ? "townhouse" : "condo",
    units: r.units ?? undefined,
    buildings: r.building_count ?? undefined,
    buildingNames: Array.isArray(r.building_names) && r.building_names.length ? r.building_names : undefined,
    storeys: r.storeys ?? undefined,
    yearBuilt: r.year_built ?? undefined,
    strataPlan: r.strata_plan || undefined,
    sizeRange: r.size_range || undefined,
    nightlyRentals: r.nightly_rentals || "unknown",
    rentalNote: r.rental_note || undefined,
    intro: r.intro || "",
    myTake: r.my_take || "",
    amenities: Array.isArray(r.amenities) ? r.amenities : [],
    feeCovers: Array.isArray(r.fee_covers) && r.fee_covers.length ? r.fee_covers : undefined,
    feeNote: r.fee_note || undefined,
    unitMix: Array.isArray(r.unit_mix) && r.unit_mix.length ? r.unit_mix : undefined,
    location: Array.isArray(r.location) && r.location.length ? r.location : undefined,
    photo: r.photo || "",
    photoCredit: r.photo_credit || "",
    status: r.status || "draft",
    answers: r.answers || {},
  };
}

export function buildingToRow(b: any) {
  const arr = (v: any) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : String(v || "").split(/\n|,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean));
  const int = (v: any) => { const n = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10); return Number.isFinite(n) ? n : null; };
  const pairs = (v: any, a: string, c: string) => (Array.isArray(v) ? v : []).map((x: any) => ({ [a]: String(x?.[a] || "").trim(), [c]: String(x?.[c] || "").trim() })).filter((x: any) => x[a]);
  return {
    site_id: b.siteId || b.site_id || null,
    city: slugify(b.city),
    slug: slugify(b.slug || b.name),
    name: String(b.name || "").trim(),
    city_label: String(b.cityLabel || b.city_label || "").trim() || null,
    street_number: String(b.streetNumber || "").trim(),
    street_word: String(b.streetWord || "").trim().toLowerCase(),
    address: String(b.address || "").trim(),
    cma_prefix: String(b.cmaPrefix || "").trim() || null,
    kind: b.kind === "townhouse" ? "townhouse" : "condo",
    units: int(b.units),
    building_count: int(b.buildings),
    building_names: arr(b.buildingNames),
    storeys: int(b.storeys),
    year_built: int(b.yearBuilt),
    strata_plan: String(b.strataPlan || "").trim() || null,
    size_range: String(b.sizeRange || "").trim() || null,
    nightly_rentals: ["allowed", "restricted", "not-allowed"].includes(b.nightlyRentals) ? b.nightlyRentals : "unknown",
    rental_note: String(b.rentalNote || "").trim() || null,
    intro: String(b.intro || "").trim() || null,
    my_take: String(b.myTake || "").trim() || null,
    amenities: arr(b.amenities),
    fee_covers: arr(b.feeCovers),
    fee_note: String(b.feeNote || "").trim() || null,
    unit_mix: pairs(b.unitMix, "type", "size"),
    location: pairs(b.location, "value", "label"),
    photo: String(b.photo || "").trim() || null,
    photo_credit: String(b.photoCredit || "").trim() || null,
    answers: b.answers && typeof b.answers === "object" ? b.answers : {},
    updated_at: new Date().toISOString(),
  };
}

/** The building for a public page, on the site that owns it (buildings-site-v1). Falls back to the static file only if the table isn't there yet. */
export async function getBuildingFor(db: any, city: string, slug: string, siteId?: string | null): Promise<BuildingFull | null> {
  const c = slugify(city), s = slugify(slug);
  if (!siteId) return null;
  const { data, error } = await db.from("buildings").select("*").eq("site_id", siteId).eq("city", c).eq("slug", s).maybeSingle();
  if (data) return rowToBuilding(data);
  if (error && /does not exist|schema cache/i.test(error.message || "")) {
    const st = staticBuildings.find((b) => b.city === c && b.slug === s);
    return st ? { ...st, status: "published" } : null;
  }
  if (error) console.error("[buildings] load failed:", error.message);
  return null;
}

/** Published buildings for one site + city (nav dropdown, /buildings index). */
export async function listBuildingsFor(db: any, city: string, siteId?: string | null): Promise<BuildingFull[]> {
  if (!siteId) return [];
  const { data, error } = await db.from("buildings").select("*").eq("site_id", siteId).eq("city", slugify(city)).eq("status", "published").order("name");
  return error ? [] : (data || []).map(rowToBuilding);
}

/** The site row for a request: the ?siteDomain= preview, else the host (localhost = bc.realestate), matched to the city. */
export async function siteForRequest(db: any, url: URL, city: string) {
  const pv = String(url.searchParams.get("siteDomain") || "").trim().toLowerCase().replace(/^www\./, "");
  let host = pv || url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.localhost$/, ".bc.realestate");
  if (host === "localhost" || host === "127.0.0.1") host = "bc.realestate";
  const c = slugify(city);
  const { data } = await db.from("sites").select("*").eq("domain", host);
  const rows: any[] = data || [];
  return rows.find((r) => slugify(r.city) === c || slugify(r.primary_city) === c) || (host === "bc.realestate" ? null : rows[0] || null);
}

/** Parse "4559 Timberline Crescent" -> number + the first distinctive street word. */
export function parseAddress(input: string) {
  const s = String(input || "").replace(/#|unit|suite/gi, " ").replace(/\s+/g, " ").trim();
  const m = s.match(/(\d+[A-Za-z]?)\s+([A-Za-z0-9][A-Za-z0-9.'-]*)(?:\s+([A-Za-z]+))?/);
  if (!m) return null;
  return { num: m[1].toUpperCase(), word: m[2].toLowerCase().replace(/[^a-z0-9]/g, ""), suffix: (m[3] || "").toLowerCase() };
}

const toks = (v: unknown) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
export const matchesAddress = (addr: unknown, num: string, word: string) => { const t = toks(addr), i = t.indexOf(num.toLowerCase()); return i !== -1 && t.slice(i + 1, i + 3).includes(word); };

const mode = (a: string[]) => { const m = new Map<string, number>(); for (const x of a) if (x) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] || ""; };
const fmt = (n: number) => Math.round(n).toLocaleString("en-CA");

/** Everything the MLS records say about one civic address: for the admin builder. */
export async function lookupBuilding(db: any, address: string) {
  const p = parseAddress(address);
  if (!p) return { error: "Type a civic address, e.g. 4559 Timberline Crescent" };
  const { data: cs } = await db.from("cma_sales")
    .select("mls_no, address, unit_number, street_number, street, street_suffix, city, sub_area, subdivision_name, complex_name, date_sold, price_sold, beds, fin_sqft_total, year_built, levels_in_unit, strata_fee, property_sub_type, public_remarks, image_url")
    .eq("street_number", p.num).ilike("address", `%${p.word}%`).order("date_sold", { ascending: false }).limit(400);
  const sales = (cs || []).filter((r: any) => matchesAddress(r.address, p.num, p.word) || String(r.street || "").toLowerCase().includes(p.word));
  const { data: lr } = await db.from("listing_rows")
    .select("mls_number, address, status, normalized_city, city, listing_brokerage, raw, images, image_url, description, listed_at, year_built, sqft, beds")
    .ilike("address", `%${p.num}%${p.word}%`).order("listed_at", { ascending: false }).limit(60);
  const listings = (lr || []).filter((r: any) => matchesAddress(r.address, p.num, p.word));

  const years = [...sales.map((r: any) => +r.year_built), ...listings.map((r: any) => +r.year_built)].filter((y) => y > 1850 && y < 2100);
  const sq = [...sales.map((r: any) => +r.fin_sqft_total), ...listings.map((r: any) => +r.sqft)].filter((n) => n > 150 && n < 10000).sort((a, b) => a - b);
  const fees = sales.map((r: any) => +r.strata_fee).filter((n) => n > 20 && n < 5000).sort((a, b) => a - b);
  const beds: Record<string, number> = {};
  for (const r of sales) { const b = r.beds == null ? "" : +r.beds === 0 ? "Studio" : `${+r.beds} bed`; if (b) beds[b] = (beds[b] || 0) + 1; }
  const units = new Set([...sales.map((r: any) => String(r.unit_number || "").toUpperCase()), ...listings.map((r: any) => (String(r.address || "").match(/^\s*([A-Za-z0-9]+)\s*-/) || [])[1]?.toUpperCase() || "")].filter(Boolean));
  const prefix = mode(sales.map((r: any) => String(r.sub_area || "").split(" ")[0]));
  const city = slugify(mode(listings.map((r: any) => r.normalized_city || r.city)) || mode(sales.map((r: any) => r.city)));
  const name = mode(sales.map((r: any) => titleCase(r.complex_name || "")).filter((n: string) => n && !/^(none|n\/a)$/i.test(n) && slugify(n) !== slugify(mode(sales.map((x: any) => x.city)))));
  const street = titleCase(mode(sales.map((r: any) => [r.street, r.street_suffix].filter(Boolean).join(" "))) || `${p.word} ${p.suffix}`);

  const brokerOf = (r: any) => String(r.listing_brokerage || r?.raw?.office?.brokerageName || r?.raw?.agents?.[0]?.brokerage?.name || "").trim();
  const photos: any[] = [];
  for (const r of listings.slice(0, 14)) {
    const imgs = (Array.isArray(r.images) ? r.images : []).map((x: any) => (typeof x === "string" ? x : x?.highRes || x?.url || "")).filter(Boolean);
    const list = imgs.length ? imgs.slice(0, 5) : [r.image_url].filter(Boolean);
    const ad = String(r.address || ""), at = ad.search(new RegExp("\\b" + p.num + "\\b"));
    const unit = at > 0 ? ad.slice(0, at).replace(/unit|#|-/gi, " ").replace(/\s+/g, " ").trim().replace(/ /g, ",") : "";
    for (const src of list) photos.push({ src, unit, brokerage: brokerOf(r), status: r.status, mls: r.mls_number });
  }
  const remarks = [...listings.map((r: any) => r.description), ...sales.map((r: any) => r.public_remarks)].map((t: any) => String(t || "").trim()).filter(Boolean);
  const uniqRemarks = [...new Set(remarks)].slice(0, 40).map((t) => t.slice(0, 600));

  return {
    parsed: p,
    suggest: {
      name: name || "",
      slug: slugify(name || `${p.num}-${street}`),
      city,
      cityLabel: titleCase(city.replace(/-/g, " ")),
      streetNumber: p.num,
      streetWord: p.word,
      address: `${p.num} ${street}${city ? ", " + titleCase(city.replace(/-/g, " ")) : ""}`,
      cmaPrefix: prefix,
      yearBuilt: years.length ? Math.min(...years) : null,
      sizeRange: sq.length ? `${fmt(sq[0])}–${fmt(sq[sq.length - 1])} sq ft` : "",
      kind: /town|row/i.test(mode(sales.map((r: any) => r.property_sub_type))) ? "townhouse" : "condo",
    },
    facts: {
      sales: sales.length,
      salesLast5y: sales.filter((r: any) => new Date(r.date_sold) >= new Date(Date.now() - 5 * 365 * 864e5)).length,
      listings: listings.length,
      active: listings.filter((r: any) => r.status === "A").length,
      unitsSeen: units.size,
      years: years.length ? [Math.min(...years), Math.max(...years)] : [],
      beds,
      feeRange: fees.length ? `$${fmt(fees[0])}–$${fmt(fees[fees.length - 1])}/mo` : "",
      complexNames: [...new Set(sales.map((r: any) => titleCase(r.complex_name || "")).filter(Boolean))].slice(0, 6),
    },
    unitList: [...units].sort(),
    photos: photos.slice(0, 48),
    remarks: uniqRemarks,
  };
}


/** buildings-facts-ai-v1: read the counts the records don't hold (units, buildings, names, storeys) out of past listing write-ups + unit numbers. */
export async function inferBuildingFacts(look: any, opts: { key: string; model?: string }) {
  if (!opts.key || !look?.remarks?.length) return null;
  const prompt = `Past MLS listing descriptions for units at one strata complex (${look.suggest?.address || ""}), and every unit number seen in its records.

UNIT NUMBERS SEEN (${(look.unitList || []).length}): ${(look.unitList || []).join(", ").slice(0, 2500)}

DESCRIPTIONS:
${look.remarks.map((t: string, i: number) => `[${i + 1}] ${t}`).join("\n").slice(0, 16000)}

Work out, only from this evidence:
- name: the complex name the descriptions use (e.g. "Silver Rock", "Timberline Lodges"), or "".
- building_names: names of separate buildings/lodges in the complex if the descriptions name them, else [].
- building_count: number of separate buildings if stated; 1 if the descriptions clearly treat it as a single building; else the count of building_names; else null.
- units: total units if a description states it, else null (never guess from the unit list alone).
- storeys: storeys of the building if stated ("4-storey", "top floor of the 4th floor") or clearly implied by unit numbers in a single building (e.g. 1xx-4xx in one building = 4), else null. If unit numbers look like they number separate buildings, use null.
Return ONLY JSON: {"name":"","building_names":[],"building_count":null,"units":null,"storeys":null}`;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": opts.key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: opts.model || "claude-sonnet-5-5", max_tokens: 900, messages: [{ role: "user", content: prompt }] }),
    });
    const o: any = await r.json();
    if (!r.ok) { console.error("[buildings] facts AI:", o?.error?.message || r.status); return { error: o?.error?.message || "AI " + r.status }; }
    const text = (o.content || []).map((c: any) => c.text || "").join("");
    const i = text.indexOf("{"), j = text.lastIndexOf("}");
    if (i < 0 || j < i) return { error: "No JSON in reply: " + text.slice(0, 160) };
    return { facts: JSON.parse(text.slice(i, j + 1)), usage: o.usage, model: o.model };
  } catch (e: any) { console.error("[buildings] facts AI:", e?.message || e); return { error: String(e?.message || e) }; }
}
