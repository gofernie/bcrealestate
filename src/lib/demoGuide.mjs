// demo-guide-v1: the sample personal guide every agent demo site gets. Shared by create-demo and scripts/add-demo-guide.mjs.
// It's written as a clearly-marked example of the kind of guide agents should write themselves (personal, local, not stats).

export function demoGuide(citySlug) {
  const city = String(citySlug || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) || "Town";
  const slug = `why-i-love-living-in-${String(citySlug || "town").toLowerCase()}`;
  const title = `Why I love living in ${city}`;
  const body = `*This is a sample guide. It shows the kind of personal, local page that helps you get found on Google and helps buyers get to know you. Open it in your admin under Pages → Guides and rewrite it in your own words, or delete it and start your own. The guide builder gives you questions and topic ideas, and free photos, so you're never staring at a blank page.*

People ask me all the time what it's actually like to live in ${city}. Not the listing-sheet version, the real one. So here's mine.

## How I ended up here

Everyone has a "how I got here" story, and buyers love hearing yours. Mine is the short version of why I stayed: the pace of life, the people, and how quickly a weekday evening can turn into something worth remembering.

## My favourite way to spend a Saturday

Start with coffee at the place where they know your order. Then a walk or a ride somewhere you can see the water or the hills. Lunch somewhere local, and an afternoon that doesn't need a plan. If you're thinking about moving here, spend one slow Saturday like this before you start looking at houses. It tells you more than any listing will.

## The neighbourhoods, honestly

Every part of ${city} has its own personality. Some are walkable and close to everything. Some are quieter, with bigger lots and more space between neighbours. Some are where young families are moving right now. Ask me which fits the way you live and I'll give you my honest take, including the ones I'd skip for what you want.

## What surprises people who move here

- How quickly they get to know their neighbours
- How much there is to do outside, all year
- That the best spots are rarely the ones in the tourist guides

## Thinking about a move?

If any of this sounds like the life you're after, let's talk. I'll show you around, tell you what I'd look for in each area, and help you find a home that fits.`;
  return {
    slug,
    title,
    eyebrow: "Sample guide",
    meta_description: `What it's really like to live in ${city}: favourite weekends, honest neighbourhood notes and what surprises people who move here.`,
    neighbourhood_copy: body,
  };
}
