// area-words-v1: what a site calls its areas. A normal city says "Areas" and "Neighbourhoods"; the Gulf Islands say "Islands".
// Set per site under Specialist site in admin (saved as sites.focus.areaWord). Page addresses don't change (/gulf-islands/areas).
const slug = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const WORDS: Record<string, [string, string]> = { islands: ["island", "islands"], communities: ["community", "communities"], towns: ["town", "towns"], villages: ["village", "villages"], valleys: ["valley", "valleys"], lakes: ["lake", "lakes"] };
export const AREA_WORD_CHOICES = Object.keys(WORDS).map((k) => [k, k[0].toUpperCase() + k.slice(1)]);
/** Markets where nobody would say "neighbourhood", on every site that covers them. */
const BY_CITY: Record<string, string> = { "gulf-islands": "islands" };

export const cleanAreaWord = (v: unknown) => (WORDS[String(v || "")] ? String(v) : "");
export function areaWords(site: any, city: unknown) {
  const c = slug(city), home = slug(site?.primary_city || site?.city);
  const key = (!home || home === c ? cleanAreaWord(site?.focus?.areaWord) : "") || BY_CITY[c] || "";
  const up = (s: string) => s[0].toUpperCase() + s.slice(1);
  const [one, many] = WORDS[key] || ["neighbourhood", "neighbourhoods"], own = !!WORDS[key];
  // own = this site has its own word. "area" and "areas" are the shorter pair a normal city also uses.
  return { own, menu: own ? up(many) : "Areas", one, many, One: up(one), Many: up(many), a: (/^[aeiou]/.test(one) ? "an " : "a ") + one, area: own ? one : "area", areas: own ? many : "areas", anArea: own ? (/^[aeiou]/.test(one) ? "an " : "a ") + one : "an area" };
}
