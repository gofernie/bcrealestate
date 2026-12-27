// ai-mix-v1: how much the AI contributes in Write your pages. "mix" (default): the agent's take leads and the AI explains, adds
// real listing patterns and buyer know-how. "light": it only tidies the agent's words. Either way it must not read like a brochure,
// and it has to list what it added so the agent can check it.
import { collectionInventory, collectionMatches } from "./collections";

export type Mix = "mix" | "light";
export const mixOf = (v: any): Mix => (v === "light" ? "light" : "mix");

export const NOT_A_BROCHURE = `NOT A BROCHURE: this must read like a knowledgeable local talking to a buyer across a table.
- Test every sentence: if it could sit on another town's page unchanged, make it specific or cut it.
- Lead with an opinion or a fact, then the reason. Say the downsides as plainly as the good parts.
- Never use: 'whether you're X or Y', 'something for everyone', 'best of both worlds', 'perfect for', 'ideal for', 'offers a', 'boasts', 'nestled', 'vibrant', 'gem', 'haven', 'sought-after', 'seals the deal', 'a mix of A, B and C' as an opener, or a closing slogan.
- No strings of three vague benefits. No adjectives doing the work of details.
- Vary the rhythm: some sentences short, some longer; paragraphs of different lengths.
- Keep the person's best lines close to how they said them, fixing only spelling and grammar. Their phrasing is what makes it theirs.
- Describe buyers by what they are after (trails, a short drive to work, less upkeep), never by age, family status, religion or similar.`;

export const mixRules = (mix: Mix) => mix === "light"
  ? `HOW MUCH TO ADD: very little. Use only facts in the person's answers and the notes supplied. Add no other fact, name, distance, price, statistic or claim. If something is unclear, leave it out.`
  : `HOW MUCH TO ADD: the person's take leads every section, and you do the explaining around it. You may add three kinds of thing:
1. WHY IT MATTERS: after a point they made, what it means in practice for a buyer (time, cost, upkeep, resale, daily life).
2. BUYER KNOW-HOW that is true for this kind of home or setting anywhere in BC, worded as something to check or ask, not as a fact about this place (for a hillside: 'ask how the driveway is in January and where the snow goes'; for a strata: 'read two years of minutes').
3. PATTERNS from the LISTING PATTERNS block if there is one, as patterns ('most of what comes up here is...'), never as exact counts or prices.
You must NOT add: any new name of a street, business, trail, school or person; any distance, date, price or statistic; any claim about this particular place that is not in the answers, the notes or the listing patterns; any story, client or opinion the person did not give. The background notes were machine-written: use a detail from them only if it is plain geography or housing type, never their market predictions.`;

export const AI_ADDED_KEY = `"ai_added": ["each claim or piece of advice in the copy that did NOT come from the person's answers, as a short plain statement under 18 words, up to 8; empty if none"]`;
export const cleanList = (v: any, n = 8, len = 220): string[] => (Array.isArray(v) ? v : []).map((x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, len)).filter(Boolean).slice(0, n);

const num = (v: any) => Number(v || 0) || 0;
const mid = (v: number[]) => { const a = v.filter((x) => x > 0).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
const LABEL: Record<string, string> = { house: "houses", condo: "condos", townhouse: "townhomes", mobile: "mobile homes", land: "land" };

/** Lasting patterns in what is for sale, for an area (area + polygon) or a home type (property_type). "" when there is too little to go on. */
export async function listingPatterns(city: string, p: any): Promise<string> {
  try {
    const all = await collectionInventory(String(city || "").trim().toLowerCase().replace(/\s+/g, "-"));
    const m = collectionMatches(p, all);
    if (m.length < 3) return "";
    const out: string[] = [], tally = (f: (l: any) => string) => { const t = new Map<string, number>(); for (const l of m) { const k = f(l); if (k) t.set(k, (t.get(k) || 0) + 1); } return [...t.entries()].sort((a, b) => b[1] - a[1]); };
    const share = (n: number) => { const r = n / m.length; return r >= 0.6 ? "most are" : r >= 0.35 ? "a good share are" : r >= 0.15 ? "some are" : ""; };
    if (!p.property_type) out.push(...tally((l) => LABEL[String(l.normalized_type || "").toLowerCase()] || "").map(([k, n]) => (share(n) ? `${share(n)} ${k}` : "")).filter(Boolean).slice(0, 3));
    else { const where = tally((l) => String(l.normalized_area || l.area || "").trim()).slice(0, 3).filter(([, n]) => n >= 2).map(([k]) => k); if (where.length) out.push(`they come up most in ${where.join(", ")}`); }
    const built = m.map((l) => num(l.year_built)).filter((y) => y > 1880); const y = mid(built); if (built.length >= 3) out.push(`typical build era: ${y >= 2015 ? "the last decade or so" : `the ${Math.floor(y / 10) * 10}s`}`);
    const size = m.map((l) => num(l.sqft)).filter((x) => x > 300); if (size.length >= 3) out.push(`typical living space: about ${Math.round(mid(size) / 100) * 100} sq ft`);
    const beds = m.map((l) => num(l.beds)).filter(Boolean); if (beds.length >= 3) out.push(`typically ${mid(beds)} bedrooms`);
    if (!p.property_type && all.length >= 20 && m.length >= 4) { const a = mid(m.map((l) => num(l.price))), b = mid(all.map((l) => num(l.price))); if (a && b) out.push(`asking prices sit ${a > b * 1.15 ? "above" : a < b * 0.85 ? "below" : "close to"} the middle of the town's market`); }
    return out.length ? `LISTING PATTERNS (from what is for sale now; use as loose patterns only):\n${out.map((x) => `- ${x}`).join("\n")}` : "";
  } catch { return ""; }
}
