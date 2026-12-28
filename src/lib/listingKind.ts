// listing-kind-v1: shared rules for which type a listing counts as, so cards, page counts and the live search agree.

/** Street address as plain text; listing_rows.address can be text, JSON text or an object. */
export const addressText = (value: any): string => {
  let a = value;
  if (typeof a === "string") {
    if (!a.trim().startsWith("{")) return a.trim();
    try { a = JSON.parse(a); } catch { return ""; }
  }
  if (!a || typeof a !== "object") return "";
  return [a.streetNumber, a.streetName || a.streetAddress, a.streetSuffix].filter(Boolean).join(" ").trim();
};

/** Filed as "Mobile" on MLS but not a mobile home for buyers. 69 Lake Pl, Nanaimo: a de-registered unit on an acre, sold for redevelopment. */
export const notReallyMobile = (mls: unknown, address: unknown) =>
  String(mls || "").replace(/[^0-9]/g, "") === "1050567" || /^69\s+lake\s+pl(ace)?\b/i.test(addressText(address));

/** Many lots are filed as "house" (or another type) on MLS. Same test the search uses for "Land". */
export const looksLikeLand = (type: unknown, propertyType: unknown, address: unknown, description: unknown) => {
  const street = addressText(address), text = `${street} ${propertyType || ""} ${description || ""}`.toLowerCase();
  return String(type || "").toLowerCase() === "land" || /^\s*(lot|lt)\b/i.test(street) ||
    /\b(vacant land|bare land|building lot|residential lot|development lot|land only|lot for sale)\b/i.test(text) ||
    /\b(vacant|bare|building|residential|serviced)\s+lot\b/i.test(text);
};
