// buildings-v1: strata buildings/complexes with their own page at /{city}/buildings/{slug}
export type Building = {
  slug: string;
  name: string;
  city: string;            // site city key, e.g. "fernie"
  cityLabel: string;
  streetNumber: string;    // civic number shared by every unit, e.g. "1500"
  streetWord: string;      // distinctive street word for matching, e.g. "mcdonald"
  address: string;         // display address
  cmaPrefix?: string;      // cma_sales sub_area prefix for this town, e.g. "Fe"
  units?: number;
  buildings?: number;      // number of buildings in the complex
  buildingNames?: string[]; // e.g. lodge names, shown in the sidebar
  sizeRange?: string;      // e.g. "400–1,297 sq ft"
  storeys?: number;
  yearBuilt?: number;
  strataPlan?: string;
  nightlyRentals?: "allowed" | "restricted" | "not-allowed" | "unknown";
  rentalNote?: string;     // plain-language rental rules shown in the STR panel
  kind?: "condo" | "townhouse"; // picks the banner illustration
  intro: string;
  amenities: string[];
  feeCovers?: string[];
  feeNote?: string;
  unitMix?: { type: string; size: string }[];
  location?: { value: string; label: string }[];
  photo?: string;          // exterior shot: your own (/images/buildings/{slug}.jpg) or a past MLS photo (credit it)
  photoCredit?: string;
};

export const buildings: Building[] = [
  {
    slug: "silver-rock",
    name: "Silver Rock",
    city: "fernie",
    cityLabel: "Fernie",
    streetNumber: "1500",
    streetWord: "mcdonald",
    address: "1500 McDonald Avenue, Fernie",
    cmaPrefix: "Fe",
    units: 96,
    buildings: 1,
    storeys: 4,
    sizeRange: "400–1,297 sq ft",
    yearBuilt: 2006,
    strataPlan: "NES3053",
    nightlyRentals: "allowed",
    intro:
      "A 96-unit condo complex between downtown Fernie and Fernie Alpine Resort, with an indoor pool and hot tub, heated underground parking, and strata fees that cover most utilities. Nightly rentals are allowed, so many units run as ski-season getaways.",
    amenities: [
      "Indoor heated pool and outdoor hot tub",
      "Steam room and fitness room",
      "Elevators",
      "Heated underground parking",
      "Storage lockers",
      "In-suite laundry",
    ],
    feeCovers: ["Water, sewer and garbage", "Electricity and gas", "Domestic hot water"],
    feeNote: "A studio listed in 2026 showed fees of $371 a month. Larger units pay more.",
    unitMix: [
      { type: "Studio", size: "~400 sq ft" },
      { type: "1 bedroom", size: "616–663 sq ft" },
      { type: "2 bedroom", size: "919–1,297 sq ft" },
      { type: "3 bedroom", size: "Ask for sizes" },
    ],
    location: [
      { value: "5 min", label: "Drive to Fernie Alpine Resort" },
      { value: "15 min", label: "Walk to downtown" },
      { value: "Elk River", label: "Trails and fishing close by" },
    ],
    photo: "https://cdn.repliers.io/crea2/IMG-10380821-29624530_2.jpg",
    photoCredit: "Photo: 221-1500 McDonald Ave · Courtesy of Century 21 Mountain Lifestyles Inc.",
  },
  {
    slug: "901-fernie",
    name: "901 Fernie",
    city: "fernie",
    cityLabel: "Fernie",
    streetNumber: "901",
    streetWord: "2nd",
    address: "901 2nd Avenue, Fernie",
    cmaPrefix: "Fe",
    units: 44,
    buildingNames: ["Schoolhouse", "The Scenic", "Moccasin"],
    sizeRange: "1,463–2,548 sq ft",
    yearBuilt: 2008,
    strataPlan: "NES3363",
    nightlyRentals: "restricted",
    rentalNote: "Rentals are allowed with restrictions, and short-term rental is possible in some units. Check the current bylaws in the strata documents for the unit you're looking at.",
    intro:
      "Downtown Fernie's landmark complex, built around the restored 1908 schoolhouse at the end of 2nd Avenue, with newer townhome buildings alongside. Big units, Three Sisters views, an on-site spa and hot tub, and a short walk to the shops and restaurants of historic downtown.",
    amenities: [
      "Restored 1908 schoolhouse building",
      "Communal hot tub and fitness room",
      "Spa 901 on site",
      "Underground parkade",
      "Mountain views from many units",
    ],
    unitMix: [
      { type: "Schoolhouse condos", size: "1,463–2,548 sq ft" },
      { type: "Townhomes", size: "1,537–1,724 sq ft" },
    ],
    location: [
      { value: "Downtown", label: "Steps to historic 2nd Avenue" },
      { value: "2 blocks", label: "To the ski shuttle stop" },
      { value: "Three Sisters", label: "Views from many units" },
    ],
    photo: "https://cdn.repliers.io/crea2/IMG-10395743-30082870_30082870_4890_1.jpg",
    photoCredit: "Photo: 103A-901 2nd Ave · Courtesy of Sotheby's International Realty Canada",
  },
  {
    slug: "timberline-lodges",
    name: "Timberline Lodges",
    city: "fernie",
    cityLabel: "Fernie",
    streetNumber: "4559",
    streetWord: "timberline",
    address: "4559 Timberline Crescent, Fernie Alpine Resort",
    cmaPrefix: "Fe",
    buildingNames: ["Aspen", "Balsam", "Juniper", "King Fir", "Pine", "Spruce"],
    sizeRange: "530–1,080 sq ft",
    yearBuilt: 1998,
    nightlyRentals: "allowed",
    rentalNote: "Short-term and long-term rentals are allowed, and many owners rent through on-site and local managers. Juniper Lodge also sells quarter shares (about 12 to 13 weeks a year). Rules vary by lodge, so check the bylaws for the unit you're looking at.",
    intro:
      "A group of lodges on Timberline Crescent at Fernie Alpine Resort, a short walk from the lifts, built in phases from the late 1990s to 2007. Mostly one- and two-bedroom condos with a shared heated outdoor pool, hot tub and fitness room, plus quarter-share suites in Juniper Lodge.",
    amenities: [
      "Heated outdoor pool and hot tub",
      "BBQ area and fitness room",
      "On-site spa",
      "Ski lockers",
      "Walk to the lifts",
    ],
    unitMix: [
      { type: "1 bedroom", size: "~650–700 sq ft" },
      { type: "2 bedroom", size: "785–1,000 sq ft" },
      { type: "Quarter shares (Juniper)", size: "850–1,080 sq ft" },
    ],
    location: [
      { value: "5 min", label: "Walk to the chairlifts" },
      { value: "8 min", label: "Drive to downtown Fernie" },
      { value: "Ski Hill Area", label: "Fernie Alpine Resort" },
    ],
    photo: "https://cdn.repliers.io/crea2/IMG-10403415-30439845_30439845_4890_1.jpg",
    photoCredit: "Photo: 526B-4559 Timberline Cres · Courtesy of eXp Realty (Fernie)",
  },
];

export const getBuilding = (city: string, slug: string) =>
  buildings.find((b) => b.city === String(city || "").toLowerCase() && b.slug === String(slug || "").toLowerCase());
