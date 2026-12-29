// directory-v1: is this home at one of these addresses? Whole words only, so "80 Fifth St" never matches "180 Fifth St".
const WORDS: Record<string, string> = { street: "st", road: "rd", avenue: "ave", drive: "dr", lane: "ln", place: "pl", crescent: "cres", highway: "hwy", boulevard: "blvd", court: "crt", north: "n", south: "s", east: "e", west: "w",
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th", eleventh: "11th", twelfth: "12th" };
export const addressTokens = (v: unknown) => String(v || "").toLowerCase().replace(/[’'.]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map((w) => WORDS[w] || w);

/** How many words of the best matching address were found (0 = not here). More words = a more exact match. */
export function matchStrength(listingAddress: unknown, addresses: unknown[]): number {
  const have = " " + addressTokens(listingAddress).join(" ") + " ";
  let best = 0;
  for (const a of addresses) { const t = addressTokens(a); if (t.length && have.includes(" " + t.join(" ") + " ")) best = Math.max(best, t.length); }
  return best;
}
export const listingAddress = (l: any) => String(l?.address || l?.raw?.address?.addressKey || "");
