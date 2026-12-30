// parking-field-v1: the MLS Parking box ("Underground", "Carport", "RV Access/Parking") for each listing, saved as details.parkingFeatures.
// Repliers only sends it when asked for (raw.ParkingFeatures). If it can't be reached, the last saved value is kept.
export async function addParkingField(
  listings: any[],
  fetchPage: (mls: string[]) => Promise<any[]>,
  loadSaved: (mls: string[]) => Promise<Map<string, string>>,
) {
  const homes = listings.filter((l) => l?.mlsNumber);
  const stats = { listings: homes.length, found: 0, kept: 0, underground: 0 };
  for (let i = 0; i < homes.length; i += 80) {
    const batch = homes.slice(i, i + 80), mls = [...new Set(batch.map((l) => String(l.mlsNumber)))];
    const got = new Map<string, string>();
    try {
      for (const row of await fetchPage(mls)) {
        const v = [row?.raw?.ParkingFeatures].flat().map((x) => String(x || "").trim()).filter(Boolean).join(", ");
        got.set(String(row.mlsNumber), v); // blank is an answer too: the box was cleared
      }
    } catch (e) {
      console.warn("Parking field lookup failed:", e instanceof Error ? e.message : e);
    }
    const missing = mls.filter((m) => !got.has(m));
    const saved = missing.length ? await loadSaved(missing).catch(() => new Map<string, string>()) : new Map<string, string>();
    for (const l of batch) {
      const id = String(l.mlsNumber), v = got.has(id) ? got.get(id) : saved.get(id);
      if (v) l.details = { ...l.details, parkingFeatures: v };
      if (got.has(id)) stats.found++; else if (v) stats.kept++;
      if (v && /underground/i.test(v)) stats.underground++;
    }
  }
  return stats;
}
