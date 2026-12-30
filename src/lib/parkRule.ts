// park-rule-v1: a "55+" mobile home page (by its address or heading) only shows homes in parks marked 55+ in the parks list.
// One rule for the page, its cards and counts, and saved-search emails, so they always agree.
import { parkForListing, refreshParks } from "./parks";
import { SAYS_55 } from "./says55";

const mobileOnly = (types: unknown) => { const t = String(types || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean); return t.length > 0 && t.every((x) => /^(mobile|manufactured)/.test(x)); };

export const is55Page = (p: any): boolean => mobileOnly(p?.property_type) && SAYS_55.test(`${p?.slug || ""} ${String(p?.hero_heading || "")}`);
export const in55Park = (listing: any): boolean => parkForListing(listing)?.category === "55-plus";
/** Listings need `address`. Call `await refreshParks()` first. */
export const keep55 = (p: any, listings: any[]): any[] => (is55Page(p) ? listings.filter(in55Park) : listings);
export { refreshParks };
