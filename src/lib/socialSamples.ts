// social-posts-v1: made-up posts for looking at the design on localhost. Loaded only by the dev server (see loadSocialPosts), never built into the live site.
// Photos from Unsplash: Mike Dice (arbutus), Toa Heftiba (coffee shop), Isaac Struna (ferry), Albert Stoynov (trail), Logan Kuzyk (beach).
import type { SocialPost } from "./socialPosts";
const ROWS: any[] = [
  { platform: "instagram", photo: "1759494081133-f8e43a828594", days: 2, areaSlug: "hammond-bay", areaName: "Hammond Bay", guide: true, caption: "Morning walk at Pipers Lagoon ☁️ Zero wind, zero people, one very good arbutus. Tell me your favourite quiet spot in Nanaimo 👇\n\n#nanaimo #hammondbay #vancouverisland" },
  { platform: "facebook", photo: "1529676468696-f3a47aba7d5d", days: 5, areaSlug: "old-city", areaName: "Old City", caption: "Between showings in the Old City ☕ Parked once, walked everywhere. If \"walkable\" is on your wish list, start here.\n\n#oldcityquarter #nanaimobc" },
  { platform: "instagram", photo: "1629066234608-3565a5672b02", days: 9, areaSlug: "departure-bay", areaName: "Departure Bay", video: true, caption: "Lunch break: 10/10 ⛴️ Departure Bay never gets old.\n\n#departurebay #islandlife" },
  { platform: "facebook", photo: "1760927564492-25529278793c", days: 14, areaSlug: "jingle-pot", areaName: "Jingle Pot", caption: "Showed a home out Jingle Pot way today and this trail is basically the backyard 🌲 Yes, I was late for the next one.\n\n#jinglepot #nanaimorealestate" },
  { platform: "facebook", photo: "", days: 20, areaSlug: "", areaName: "", caption: "The question I get every single week: \"should we wait until spring?\" 🤷 Honestly, it depends on what you're selling. Send me a message and I'll give you a straight answer." },
  { platform: "instagram", photo: "1709928863932-a11c685508c0", days: 26, areaSlug: "departure-bay", areaName: "Departure Bay", caption: "Everybody ends up on the same log by sunset 🔥 Happy Friday, Nanaimo.\n\n#departurebay" },
];
const pic = (id: string, w: number) => (id ? `https://images.unsplash.com/photo-${id}?w=${w}&q=75&auto=format&fit=max` : "");
export const SAMPLES: SocialPost[] = ROWS.map((r, i) => ({
  id: "sample-" + i, platform: r.platform, url: "", caption: r.caption, image: pic(r.photo, 1200), imageSm: pic(r.photo, 640), isVideo: !!r.video, postedOn: new Date(Date.now() - r.days * 864e5).toISOString().slice(0, 10),
  city: "nanaimo", areaSlug: r.areaSlug, areaName: r.areaName, guide: r.guide ? { title: "Sample guide", href: "/nanaimo/guides" } : null,
}));

