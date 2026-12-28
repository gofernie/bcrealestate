// area-lines-v1: the agent's own one-line take on each area (sites.area_lines), asked for at /admin/area-lines.
export const LINE_MAX = 120;
export type AreaLine = { who: string; catch: string; line: string };
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const cleanAreaLine = (v: any): AreaLine => ({ who: text(v?.who, 600), catch: text(v?.catch, 600), line: text(v?.line, LINE_MAX) });
export const areaLinesCity = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
/** One city's lines from a sites row, keyed like the Explore by area cards (areaFactsKey). */
export function areaLinesFor(siteRow: any, city: string): Record<string, AreaLine> {
  const all = siteRow?.area_lines?.[areaLinesCity(city)];
  return all && typeof all === "object" ? Object.fromEntries(Object.entries(all).map(([k, v]) => [k, cleanAreaLine(v)])) : {};
}
