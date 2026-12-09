// copy-similarity-v1: how much of one text reuses another's wording (5-word runs). 0 = nothing shared, 1 = a copy.
// Used to decide whether an agent site's version of a page is really its own (own canonical) or a near-copy (point at bc.realestate).
const words = (s: string) => String(s || "").toLowerCase().replace(/<[^>]*>/g, " ").replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
const shingles = (s: string, n = 5) => { const w = words(s), out = new Set<string>(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" ")); return out; };

// Share of the candidate's 5-word runs that also appear in the original.
export function copyOverlap(candidate: string, original: string): number {
  const a = shingles(candidate), b = shingles(original);
  if (a.size < 8 || !b.size) return 0;
  let hit = 0; for (const s of a) if (b.has(s)) hit++;
  return hit / a.size;
}

export const OWN_COPY_MIN_WORDS = 80;   // shorter than this is too thin to count as its own page
export const NEAR_COPY_OVERLAP = 0.3;   // 30%+ reused wording reads as a copy

export function isOwnCopy(candidate: string, original: string): boolean {
  return words(candidate).length >= OWN_COPY_MIN_WORDS && copyOverlap(candidate, original) < NEAR_COPY_OVERLAP;
}
