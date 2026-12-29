// page-ideas-v1: what a specialist site should write next. Shown at /admin/page-ideas; each idea opens the right builder filled in.
// Titles only. The agent supplies the substance, so nothing here states a rule, price or fact that could go out of date.
export type GuideIdea = { title: string; why: string };
export type PageIdea = { title: string; slug: string; fields: Record<string, string>; why: string; count: { types?: string[]; maxPrice?: number; minPrice?: number; beds?: number; minYear?: number; acres?: number; water?: string } };
export type ListIdea = { title: string; one: string; why: string };
export type IdeaSet = { key: string; label: string; guides: GuideIdea[]; pages: PageIdea[]; lists: ListIdea[] };

const MOBILE = ["mobile", "mobiles", "mobile-home", "mobile-homes", "manufactured"];

export function ideaSet(key: string, place: string): IdeaSet {
  const P = place;
  const sets: Record<string, IdeaSet> = {
    mobile: {
      key, label: "mobile homes",
      guides: [
        { title: `Buying a mobile home in ${P}: where to start`, why: "The page most first-time mobile buyers are looking for." },
        { title: `Pad rent in ${P}: what it covers and what to ask`, why: "Everyone asks about it, and few sites explain it well." },
        { title: "How to finance a mobile home in a park", why: "Lenders treat park homes differently. Share which routes have worked for your clients." },
        { title: "Getting approved by a mobile home park", why: "Walk through what parks have asked your buyers for." },
        { title: `55+ mobile home parks in ${P}: how the age rules work`, why: "Pairs with your park pages." },
        { title: `Mobile home parks in ${P} that take pets`, why: "A common deal-breaker. Say what you've seen parks agree to." },
        { title: "What to check on an older mobile home", why: "Roof, wiring, plumbing, insulation: the things you look at first." },
        { title: "Own the land or rent the pad?", why: "The trade-offs, in your own words." },
        { title: `Selling your mobile home in ${P}`, why: "Brings in sellers, not just buyers." },
      ],
      pages: [
        { title: `Mobile homes under $200,000`, slug: "mobile-homes-under-200k", fields: { property_type: "mobile", price_max_custom: "200000" }, why: "", count: { types: MOBILE, maxPrice: 200000 } },
        { title: `Mobile homes under $300,000`, slug: "mobile-homes-under-300k", fields: { property_type: "mobile", price_max_custom: "300000" }, why: "", count: { types: MOBILE, maxPrice: 300000 } },
        { title: `Three-bedroom mobile homes`, slug: "3-bedroom-mobile-homes", fields: { property_type: "mobile", beds_min: "3" }, why: "", count: { types: MOBILE, beds: 3 } },
        { title: `Newer mobile homes (2000 and up)`, slug: "newer-mobile-homes", fields: { property_type: "mobile", min_year: "2000" }, why: "", count: { types: MOBILE, minYear: 2000 } },
      ],
      lists: [{ title: "Mobile home parks", one: "park", why: "Age rule, pet rule, your notes and the homes for sale in each." }],
    },
    waterfront: {
      key, label: "waterfront",
      guides: [
        { title: `Buying oceanfront in ${P}: what I check first`, why: "Your inspection list, in your own words." },
        { title: "Low bank, high bank, walk-on: what the words mean", why: "Buyers search these terms and get them mixed up." },
        { title: "Docks, moorage and the foreshore: what you do and don't own", why: "A surprise for many buyers. Have your lawyer check the legal parts." },
        { title: "Erosion and seawalls: questions to ask before you buy", why: "Share what has come up in your own deals." },
        { title: "Septic and wells on waterfront lots", why: "Common outside town, and new to city buyers." },
        { title: "Insuring a waterfront home", why: "What your clients have run into." },
        { title: `Oceanfront condo or oceanfront house in ${P}?`, why: "Helps buyers who are still deciding." },
      ],
      pages: [
        { title: "Oceanfront condos", slug: "oceanfront-condos", fields: { property_type: "condo", template: "waterfront", waterfront_subtype: "oceanfront" }, why: "", count: { types: ["condo", "condos", "apartment"], water: "oceanfront" } },
        { title: "Oceanfront houses", slug: "oceanfront-houses", fields: { property_type: "house", template: "waterfront", waterfront_subtype: "oceanfront" }, why: "", count: { types: ["house", "houses", "home", "homes"], water: "oceanfront" } },
        { title: "Lakefront homes", slug: "lakefront-homes", fields: { template: "waterfront", waterfront_subtype: "lakefront" }, why: "", count: { water: "lakefront" } },
      ],
      lists: [{ title: "Beaches", one: "beach", why: "Your notes, with the closest homes for sale." }, { title: "Boat launches", one: "boat launch", why: "Useful to every boating buyer." }, { title: "Marinas", one: "marina", why: "Pairs with your moorage guide." }],
    },
    condo: {
      key, label: "condos",
      guides: [
        { title: "How I read strata documents", why: "Shows buyers what you do for them." },
        { title: "Strata fees: what's a red flag and what isn't", why: "Everyone asks." },
        { title: `First condo in ${P}: my advice`, why: "Speaks to first-time buyers." },
        { title: `Downsizing to a condo in ${P}`, why: "Speaks to sellers too." },
        { title: "Rental and pet bylaws: what to check", why: "The two rules that end the most deals." },
        { title: "New build or older building?", why: "The trade-offs, in your own words." },
      ],
      pages: [
        { title: "Two-bedroom condos", slug: "2-bedroom-condos", fields: { property_type: "condo", beds_min: "2" }, why: "", count: { types: ["condo", "condos", "apartment"], beds: 2 } },
        { title: "Condos under $400,000", slug: "condos-under-400k", fields: { property_type: "condo", price_max_custom: "400000" }, why: "", count: { types: ["condo", "condos", "apartment"], maxPrice: 400000 } },
      ],
      lists: [],
    },
    acreage: {
      key, label: "acreages",
      guides: [
        { title: `Buying an acreage near ${P}: what I check first`, why: "Your list, in your own words." },
        { title: "Wells and septic: what to ask", why: "New to most buyers from town." },
        { title: "The Agricultural Land Reserve: questions to ask before you buy", why: "It affects what you can build and do. Link to the official rules." },
        { title: "Keeping horses: what to look for in a property", why: "Fencing, water, footing, access: what you've learned." },
        { title: "Heating, power and internet outside town", why: "The practical things people forget." },
        { title: "Clearing, driveways and outbuildings: what they cost in real life", why: "Use examples from your own clients." },
      ],
      pages: [
        { title: "Homes on 2+ acres", slug: "homes-on-2-acres", fields: { property_type: "house", min_lot_sqft: "87120" }, why: "", count: { types: ["house", "houses", "home", "homes"], acres: 2 } },
        { title: "Homes on 5+ acres", slug: "homes-on-5-acres", fields: { property_type: "house", min_lot_sqft: "217800" }, why: "", count: { types: ["house", "houses", "home", "homes"], acres: 5 } },
      ],
      lists: [{ title: "Trails", one: "trail", why: "Your notes, with the closest homes for sale." }, { title: "Farm and feed stores", one: "store", why: "Local knowledge a big site won't have." }],
    },
    area: {
      key, label: P,
      guides: [
        { title: `Why I love living in ${P}`, why: "Only you can write this one." },
        { title: `${P} streets and pockets: how they differ`, why: "The local detail that big sites miss." },
        { title: `What I tell buyers moving to ${P}`, why: "Your usual advice, written down once." },
        { title: `${P} for retirees: my honest take`, why: "A common search." },
        { title: `What does your money buy in ${P}?`, why: "Pairs with your market page." },
        { title: `Selling a home in ${P}`, why: "Brings in sellers, not just buyers." },
      ],
      pages: [], lists: [{ title: "Beaches", one: "beach", why: "Your notes, with the closest homes for sale." }, { title: "Parks and trails", one: "park", why: "What people do on a Saturday." }, { title: "Schools", one: "school", why: "Stick to facts, and link to each school's own site." }],
    },
  };
  return sets[key];
}

/** What a site specializes in, from its Specialist site setting. No setting means its town. */
export function ideaKeys(focus: any, domain: string): string[] {
  const k: string[] = [];
  if (focus?.types?.includes("mobile") || domain === "nanaimomobiles.com") k.push("mobile");
  if (focus?.waterfront) k.push("waterfront");
  if (focus?.types?.includes("condo")) k.push("condo");
  if (focus?.minAcres) k.push("acreage");
  if (focus?.areas?.length || !k.length) k.push("area");
  return k;
}
