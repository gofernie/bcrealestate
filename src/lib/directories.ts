// directory-v1: lists on a site (parks, beaches, marinas...), each entry with its own page. Made at /admin/directory.
import { slugify } from "./directorySlug";
export { slugify };
export type Directory = { id: string; siteId: string; city: string; slug: string; title: string; singular: string; intro: string; kind: "places" | "parks"; status: string };
export type Entry = { id: string; directoryId: string; slug: string; name: string; address: string; lat: number | null; lng: number | null; summary: string; myTake: string; highlights: string[]; facts: { label: string; value: string }[]; matchAddresses: string[]; photo: string; photoCredit: string; extra: any; answers: any; status: string; updatedAt: string };

const str = (v: unknown, max = 4000) => String(v ?? "").trim().slice(0, max);
const list = (v: unknown, max = 40) => (Array.isArray(v) ? v : String(v || "").split("\n")).map((x) => str(x, 200)).filter(Boolean).slice(0, max);
const num = (v: unknown, lim: number) => { if (v === "" || v == null) return null; const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= lim ? n : null; };
const webUrl = (v: unknown) => (/^https?:\/\//i.test(str(v)) ? str(v, 1000) : "");

export const rowToDir = (r: any): Directory => ({ id: r.id, siteId: r.site_id, city: r.city, slug: r.slug, title: r.title, singular: r.singular || "place", intro: r.intro || "", kind: r.kind === "parks" ? "parks" : "places", status: r.status });
export const rowToEntry = (r: any): Entry => ({ id: r.id, directoryId: r.directory_id, slug: r.slug, name: r.name, address: r.address || "", lat: r.lat, lng: r.lng, summary: r.summary || "", myTake: r.my_take || "", highlights: r.highlights || [], facts: Array.isArray(r.facts) ? r.facts : [], matchAddresses: r.match_addresses || [], photo: r.photo || "", photoCredit: r.photo_credit || "", extra: r.extra || {}, answers: r.answers || {}, status: r.status, updatedAt: r.updated_at || "" });
export function entryToRow(e: any) {
  const x = e.extra || {};
  return {
    slug: slugify(e.slug || e.name), name: str(e.name, 140), address: str(e.address, 200) || null, lat: num(e.lat, 90), lng: num(e.lng, 180),
    summary: str(e.summary, 1200) || null, my_take: str(e.myTake, 8000) || null, highlights: list(e.highlights, 12),
    facts: (Array.isArray(e.facts) ? e.facts : []).map((f: any) => ({ label: str(f?.label, 60), value: str(f?.value, 240) })).filter((f: any) => f.label && f.value).slice(0, 14),
    match_addresses: list(e.matchAddresses), photo: webUrl(e.photo) || null, photo_credit: str(e.photoCredit, 160) || null,
    extra: { age: str(x.age, 80), category: str(x.category, 20), pets: str(x.pets, 240), petType: str(x.petType, 20),
      // park-questions-v1: answers that fill their own spots on a park page
      padIncludes: str(x.padIncludes, 240), rentals: str(x.rentals, 240), parking: str(x.parking, 240), amenities: str(x.amenities, 240), nearby: list(x.nearby, 8), confirm: list(x.confirm, 6) },
    answers: e.answers && typeof e.answers === "object" ? e.answers : {}, updated_at: new Date().toISOString(),
  };
}

export const dirPath = (d: Directory) => (d.kind === "parks" ? "/mobile-home-parks-in-nanaimo" : `/${d.city}/directory/${d.slug}`);
export const entryPath = (d: Directory, slug: string) => (d.kind === "parks" ? `/parks/${slug}` : `${dirPath(d)}/${slug}`);

const missing = (e: any) => /does not exist|schema cache/i.test(e?.message || "");
export const tableMissing = missing;

/** A site's directory with its entries. Drafts only when asked (admin preview). */
export async function loadDirectory(db: any, siteId: string | undefined, city: string, slug: string, drafts = false): Promise<{ dir: Directory; entries: Entry[] } | null> {
  if (!siteId) return null;
  const { data: d, error } = await db.from("directories").select("*").eq("site_id", siteId).eq("city", slugify(city)).eq("slug", slugify(slug)).maybeSingle();
  if (error && !missing(error)) console.error("[directory] load failed:", error.message);
  if (!d || (d.status !== "published" && !drafts)) return null;
  let q = db.from("directory_entries").select("*").eq("directory_id", d.id).order("name");
  if (!drafts) q = q.eq("status", "published");
  const { data: es, error: e2 } = await q;
  if (e2) console.error("[directory] entries failed:", e2.message);
  return { dir: rowToDir(d), entries: (es || []).map(rowToEntry) };
}

/** Published lists that have at least one published entry: nav links and the sitemap. */
export async function publishedDirectories(db: any, siteIds: string[]): Promise<{ dir: Directory; entries: { slug: string; updated_at: string }[] }[]> {
  if (!siteIds.length) return [];
  const { data, error } = await db.from("directories").select("*, directory_entries(slug, status, updated_at)").in("site_id", siteIds).eq("status", "published").order("title");
  if (error) { if (!missing(error)) console.error("[directory] list failed:", error.message); return []; }
  return (data || []).map((r: any) => ({ dir: rowToDir(r), entries: (r.directory_entries || []).filter((e: any) => e.status === "published") })).filter((x: any) => x.entries.length);
}
