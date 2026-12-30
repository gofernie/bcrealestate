// gulf-islands-v1: the Gulf Islands market. City names exactly as the feeds spell them (checked in the live feed Dec 30, 2026).
// Salt Spring is "Salt Spring" in the Island MLS and "Salt Spring Island" in the national feed (DDF).
export const GULF_ISLAND_AREAS: Record<string, string> = {
  "salt spring": "salt spring island", "salt spring island": "salt spring island",
  "pender island": "pender island", "galiano island": "galiano island", "mayne island": "mayne island", "saturna island": "saturna island",
  "gabriola island": "gabriola island", "mudge island": "mudge island", "decourcy island": "de courcy island", "ruxton island": "ruxton island",
  "thetis island": "thetis island", "gulf islands": "other islands",
};
export const GULF_ISLANDS_FETCH_CITIES = ["Salt Spring", "Salt Spring Island", "Pender Island", "Galiano Island", "Mayne Island", "Saturna Island", "Gabriola Island", "Mudge Island", "Decourcy Island", "Ruxton Island", "Thetis Island", "Gulf Islands"];

const num = (l: any) => String(l?.address?.streetNumber || "").trim().toLowerCase();
const street = (l: any) => String(l?.address?.streetName || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
const unit = (l: any) => String(l?.address?.unitNumber || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** The national feed repeats some Island MLS homes under another number. Keep the MLS copy: same street address and the same price. */
export function dropNationalRepeats(listings: any[]) {
  const mls = listings.filter((l) => String(l?.boardId) !== "86");
  return listings.filter((l) => {
    if (String(l?.boardId) !== "86" || !num(l) || !street(l)) return true;
    return !mls.some((m) => num(m) === num(l) && street(m) === street(l) && Math.abs(Number(m.listPrice) - Number(l.listPrice)) < 2 && (!unit(m) || !unit(l) || unit(m) === unit(l)));
  });
}
