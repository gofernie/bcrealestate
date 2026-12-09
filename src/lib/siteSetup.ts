// site-setup-v1: shared helpers for the site setup page (3 featured areas + the five home-type searches).
export const SETUP_TYPES: { slug: string; type: string; label: string; plural: string }[] = [
  { slug: "condos", type: "condo", label: "Condos", plural: "condos" },
  { slug: "land", type: "land", label: "Land", plural: "lots and land" },
  { slug: "mobile-homes", type: "mobile", label: "Mobile Homes", plural: "mobile and manufactured homes" },
  { slug: "townhomes", type: "townhouse", label: "Townhomes", plural: "townhomes" },
  { slug: "homes", type: "house", label: "Homes", plural: "detached homes" },
];

export const AREA_QUESTIONS: [string, string][] = [
  ["like", "What's it like, in your own words? (feel, setting, what's nearby)"],
  ["who", "Who is it right for, and what do people love about it?"],
];

export const cityKeys = (city: string) => { const c = String(city || "").toLowerCase().trim(); return [...new Set([c, c.replace(/-/g, " "), c.replace(/\s+/g, "-")])]; };
export const titleCase = (s: string) => String(s || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const money = (x: number) => (x >= 995000 ? "$" + String(Number((x / 1e6).toFixed(x >= 1e7 ? 1 : 2))) + "M" : "$" + Math.round(x / 1e3) + "K");
const median = (v: number[]) => { const a = v.filter((x) => x > 0).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };

// A plain data line for a type card when the agent hasn't written one: count, typical range, median ask.
export function typeDataLine(rows: any[], type: string, plural: string, cityName: string): string {
  const FRACTIONAL = /fraction|quarter[- ]?(share|ownership|interest)|shared ownership|co-?ownership|time ?share|interval ownership/i; // shares of a property would drag the range down
  const prices = (rows || []).filter((r) => r.normalized_type === type && !FRACTIONAL.test(String(r.description || ""))).map((r) => Number(r.price || 0)).filter((x) => x > 0).sort((a, b) => a - b);
  if (!prices.length) return `No ${plural} for sale in ${cityName} right now.`;
  if (prices.length < 3) return `${prices.length} ${prices.length === 1 ? "listing" : "listings"} for sale in ${cityName}, asking ${money(prices[0])}${prices.length > 1 ? "–" + money(prices[prices.length - 1]) : ""}.`;
  const at = (k: number) => prices[Math.min(prices.length - 1, Math.round(k * (prices.length - 1)))];
  return `${prices.length} for sale in ${cityName}, mostly ${money(at(0.1))}–${money(at(0.9))}, with a median ask near ${money(median(prices))}.`;
}

// live-type-stat-v1: the short live line a home-type card starts with on the home page
export function typeStatLine(rows: any[], type: string): string {
  const FRACTIONAL = /fraction|quarter[- ]?(share|ownership|interest)|shared ownership|co-?ownership|time ?share|interval ownership/i;
  const p = (rows || []).filter((r) => r.normalized_type === type && !FRACTIONAL.test(String(r.description || ""))).map((r) => Number(r.price || 0)).filter((x) => x > 0).sort((a, b) => a - b);
  if (!p.length) return "None for sale right now.";
  return `${p.length} for sale, median ${money(p[Math.floor(p.length / 2)])}.`;
}
