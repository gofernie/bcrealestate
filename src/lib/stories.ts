// cedar-bowl-story-v1: hand-built story pages (src/pages/[city]/guides/<slug>.astro) that aren't rows in guide_pages.
// Listing them here puts them on that site's Guides page and in its sitemap.
export type Story = { domain: string; city: string; slug: string; title: string; meta_description: string; hero_image_url: string; updated_at: string };

export const STORIES: Story[] = [
  {
    domain: "fernie.homes",
    city: "fernie",
    slug: "dear-cedar-bowl",
    title: "Dear Cedar Bowl: I’ve been seeing other runs",
    meta_description: "A little love letter to Cedar Bowl, fond ski memories, and the Cedar High Traverse at Fernie Alpine Resort.",
    hero_image_url: "/images/stories/cedar-bowl/card-sm.webp",
    updated_at: "2026-12-26",
  },
];

export const storiesFor = (domain: string) => STORIES.filter((s) => s.domain === String(domain || "").trim().toLowerCase().replace(/^www\./, ""));
