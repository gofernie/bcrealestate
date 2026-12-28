// home-order-v1: the home page sections an agent can reorder (sites.home_order), in their standard order.
export type HomeSection = { key: string; label: string; hint: string };
export const HOME_SECTIONS: HomeSection[] = [
  { key: "collections", label: "Find your kind of home", hint: "Photo cards for areas, home types and collections." },
  { key: "listings", label: "All listings", hint: "Every home for sale, with the filters and map." },
  { key: "agent", label: "About you", hint: "Your photo, intro and contact buttons." },
  { key: "homeworth", label: "What's my home worth", hint: "The address box that brings in sellers." },
  { key: "market", label: "Market snapshot", hint: "Prices, trend and who has the upper hand." },
  { key: "news", label: "Local news", hint: "What's happening in town. Shows when there are recent stories." },
  { key: "areas", label: "Explore by area", hint: "Each area with a photo, your line and prices." },
  { key: "guides", label: "Local guides", hint: "Shows once you've published a guide." },
];
const KEYS = HOME_SECTIONS.map((s) => s.key);

/** Sections an agent can't switch off. */
export const HOME_LOCKED = ["listings"];

/** Sections switched off. They're saved in the same list with a minus in front: ["areas", "listings", "-news"]. */
export function homeHidden(saved: unknown): string[] {
  const list = (Array.isArray(saved) ? saved : []).map(String);
  return KEYS.filter((k) => list.includes("-" + k) && !HOME_LOCKED.includes(k));
}

/** The sections to show, in order: known names only, no repeats, switched-off ones left out, and any missing section put back after the one it normally follows. */
export function homeOrder(saved: unknown): string[] {
  const off = homeHidden(saved);
  const out = [...new Set((Array.isArray(saved) ? saved : []).map(String).filter((k) => KEYS.includes(k) && !off.includes(k)))];
  KEYS.forEach((k, i) => {
    if (out.includes(k) || off.includes(k)) return;
    const prev = KEYS.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
  });
  return out;
}
