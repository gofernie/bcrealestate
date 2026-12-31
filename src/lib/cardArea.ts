export function cardArea(l: any): string {
  const raw = l?.normalized_area || l?.area || l?.neighborhood || l?.neighbourhood || l?.addressObj?.neighborhood || l?.address?.neighborhood || l?.details?.area || l?.area_name || l?.raw?.address?.neighborhood || "";
  const s = String(raw).replace(/\u2713/g, "").replace(/^(feru|fe|se|sw|pq|na|ob|sk|co|pa|vi|cr|cv|du|isl|gi)(\s*-\s*|\s+)/i, "").replace(/-(neighbourhood|neighborhood|area)$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s.toLowerCase() === "unknown") return "";
  // card-area-v2: only hide the area when it repeats the market the card is shown under. The feed's own city can be the area itself
  // (a Pender home's city is "Pender Island", its market is the Gulf Islands), and then the area is just what a buyer needs to see.
  const cities = [String(l?.normalized_city || l?.city || "").replace(/-/g, " ").toLowerCase().trim()];
  if (cities.includes(s.toLowerCase())) return "";
  return s.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/(['\u2019])S\b/g, "$1s");
}
