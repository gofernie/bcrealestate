// saanich-split-v1: the feed files every Saanich home under "saanich". The drawn neighbourhoods say whether it is East or West.
import { polygonRings, insidePolygon } from "./intentCounts";
import { memo } from "./memo";

/** A filter for listing rows (they need lat and lng). Lets everything through for any other city, or if no areas are drawn. */
export async function saanichFilter(city: unknown, db: any): Promise<(row: any) => boolean> {
  const slug = String(city || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (slug !== "saanich-east" && slug !== "saanich-west") return () => true;
  const { data, error }: any = await memo("saanich-split:" + slug, 10 * 60 * 1000, () =>
    db.from("area_boundaries").select("polygon_geojson").in("city", [slug, slug.replace("-", " ")]).not("polygon_geojson", "is", null));
  if (error) console.error("Saanich split:", error.message);
  const shapes = (data || []).map((b: any) => polygonRings(b.polygon_geojson)).filter((rings: any[]) => rings.length);
  return shapes.length ? (row: any) => shapes.some((rings: any[]) => insidePolygon(row, rings)) : () => true;
}
