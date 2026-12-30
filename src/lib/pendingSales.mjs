// count-firm-pendings-v1: monthly sales counts include deals that are firm but have not completed yet.
// Only MLS numbers are read here, never the agreed price. Prices still come from completed sales only.
export const PENDING_STATUSES = ["Sc"]; // the feed's code for a pending sale

// Same towns as CITY_FETCH_GROUPS in src/lib/listings/refreshListingMarket.ts, so the nightly job and the hourly job count the same area.
const OCEANSIDE = ["Parksville", "Errington", "Coombs", "Hilliers", "Nanoose Bay", "Qualicum Beach", "Qualicum North", "French Creek", "Fairwinds", "Little Qualicum River Village", "Bowser/Deep Bay"];
export const GROUPS = {
  "gulf islands": ["Salt Spring", "Salt Spring Island", "Pender Island", "Galiano Island", "Mayne Island", "Saturna Island", "Gabriola Island", "Mudge Island", "Decourcy Island", "Ruxton Island", "Thetis Island", "Gulf Islands"],
  "columbia valley": ["Invermere", "Windermere", "Radium Hot Springs", "Panorama"],
  comox: ["Comox", "Courtenay", "Cumberland", "Black Creek", "Merville", "Union Bay", "Fanny Bay", "Royston", "Denman Island"],
  parksville: OCEANSIDE,
  "qualicum beach": OCEANSIDE,
  duncan: ["Duncan", "Chemainus", "Cowichan Bay", "Cowichan Station/Glenora", "Crofton", "Honeymoon Bay", "Ladysmith", "Lake Cowichan", "Saltair", "Youbou", "Shawnigan Lake", "Mill Bay", "Cobble Hill"],
};
export const fetchCities = (city) => GROUPS[String(city).toLowerCase().replace(/-/g, " ").trim()] || [city];

/** MLS numbers that went firm between two dates and are still pending. request(params) returns one page of results. */
export async function pendingMls(request, startDate, endDate, statuses = PENDING_STATUSES) {
  const ids = new Set();
  for (const st of statuses) {
    let page = 1, pages = 1;
    do {
      const p = new URLSearchParams();
      p.set("status", "U");
      p.set("lastStatus", st);
      p.set("minSoldDate", startDate); // the date the deal went firm
      p.set("maxSoldDate", endDate);
      p.set("resultsPerPage", "100");
      p.set("pageNum", String(page));
      p.set("fields", "mlsNumber");
      const body = await request(p);
      for (const l of body.listings || []) if (l?.mlsNumber) ids.add(String(l.mlsNumber));
      pages = Number(body.numPages || 1);
      page += 1;
    } while (page <= pages);
  }
  return ids;
}

/** Completed sales plus firm pendings, each MLS number once. */
export function countWithPending(sold, pending) {
  const done = new Set(sold.map((l) => String(l.mlsNumber || "")));
  return sold.length + [...pending].filter((id) => !done.has(id)).length;
}
