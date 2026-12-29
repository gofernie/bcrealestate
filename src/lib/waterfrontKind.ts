// waterfront-field-v1. Chris's rule: the MLS Waterfront checkbox (Lake / Ocean / River) decides, never the View or the ad copy.
// Repliers flattens that box to details.waterfront = "Y"; the real value is raw.WaterfrontFeatures ("Ocean Front", "Waterfront on lake").
export type WaterKind = "oceanfront" | "lakefront" | "riverfront" | "waterfront";

export function waterfrontKind(field: unknown): WaterKind {
  const f = String(field || "").toLowerCase();
  if (/\b(ocean|sea)\b/.test(f)) return "oceanfront"; // "Ocean Front, River Front" (an estuary) counts as ocean
  if (/\blake\b/.test(f)) return "lakefront";
  if (/\b(river|creek|stream)\b/.test(f)) return "riverfront";
  return "waterfront";
}

// Puts the checkbox on each waterfront listing as details.waterfrontType. If Repliers can't be reached, the last saved value is kept.
export async function addWaterfrontField(
  listings: any[],
  fetchPage: (mls: string[]) => Promise<any[]>,
  loadSaved: (mls: string[]) => Promise<Map<string, string>>,
) {
  const homes = listings.filter((l) => l?.mlsNumber && /^(y|yes|true)$/i.test(String(l?.details?.waterfront ?? "")));
  const stats = { waterfront: homes.length, found: 0, kept: 0, unknown: 0 };
  for (let i = 0; i < homes.length; i += 40) {
    const batch = homes.slice(i, i + 40);
    const mls = [...new Set(batch.map((l) => String(l.mlsNumber)))];
    const got = new Map<string, string>();
    try {
      for (const row of await fetchPage(mls)) {
        const v = [row?.raw?.WaterfrontFeatures].flat().map((x) => String(x || "").trim()).filter(Boolean).join(", ");
        if (v) got.set(`${row.boardId ?? ""}|${row.mlsNumber}`, v).set(String(row.mlsNumber), v);
      }
    } catch (e) {
      console.warn("Waterfront field lookup failed:", e instanceof Error ? e.message : e);
    }
    const missing = batch.filter((l) => !got.has(String(l.mlsNumber)));
    const saved = missing.length ? await loadSaved(missing.map((l) => String(l.mlsNumber))).catch(() => new Map<string, string>()) : new Map<string, string>();
    for (const l of batch) {
      const id = String(l.mlsNumber);
      const fresh = got.get(`${l.boardId ?? ""}|${id}`) || got.get(id);
      const v = fresh || saved.get(id);
      if (v) l.details = { ...l.details, waterfrontType: v };
      if (fresh) stats.found++; else if (v) stats.kept++; else stats.unknown++;
    }
  }
  return stats;
}
