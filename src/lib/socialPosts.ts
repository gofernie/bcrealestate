// social-posts-v1: an agent's social posts, shown on their site by components/SocialPosts.astro and added at /admin/social-feed.
import { createClient } from "@supabase/supabase-js";

export const PLATFORMS: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", other: "Other" };
export type SocialPost = {
  id: string; platform: string; url: string; caption: string; image: string; imageSm: string; isVideo: boolean; postedOn: string;
  city: string; areaSlug: string; areaName: string; guide: { title: string; href: string } | null;
};

export const citySlug = (v: unknown) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const HOSTS: [RegExp, string][] = [
  [/(^|\.)(instagram\.com|instagr\.am)$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/, "facebook"],
  [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
];
/** A pasted link, tidied up: which network it's from, and the address without tracking codes. Null if it isn't a web link. */
export function readLink(raw: unknown): { platform: string; url: string } | null {
  const t = String(raw || "").trim(); if (!t) return null;
  let u: URL; try { u = new URL(/^https?:\/\//i.test(t) ? t : "https://" + t); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
  u.protocol = "https:"; u.hash = ""; u.username = ""; u.password = "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|igsh|igshid|mibextid|si$|_r$|_t$|rdid|share_url)/i.test(k)) u.searchParams.delete(k);
  return { platform: HOSTS.find(([re]) => re.test(u.hostname.toLowerCase()))?.[1] || "other", url: u.toString().slice(0, 600) };
}

export const tableMissing = (e: any) => /does not exist|schema cache/i.test(e?.message || "");

/** A site's posts for one market, newest first. Add an area to get only the posts about it. Never throws: no posts simply means no section. */
export async function loadSocialPosts(o: { siteId?: string | null; city: string; area?: string; limit?: number }): Promise<SocialPost[]> {
  const posts = await readPosts(o);
  // sample posts: dev server only, chriscrump.com only, filling in after any real ones. Delete these lines and socialSamples.ts when they're no longer useful.
  if (import.meta.env.DEV && o.siteId && posts.length < (o.limit || 4)) {
    const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const { data } = await db.from("sites").select("domain").eq("id", o.siteId).maybeSingle();
    if (/^(www\.)?chriscrump\.com$/i.test(String(data?.domain || ""))) {
      const { SAMPLES } = await import("./socialSamples");
      return [...posts, ...SAMPLES.filter((p) => p.city === citySlug(o.city) && (!o.area || p.areaSlug === citySlug(o.area)))].slice(0, o.limit || 4);
    }
  }
  return posts;
}
async function readPosts(o: { siteId?: string | null; city: string; area?: string; limit?: number }): Promise<SocialPost[]> {
  if (!o.siteId) return [];
  try {
    const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    let q = db.from("site_social_posts").select("*").eq("site_id", o.siteId).eq("status", "shown").eq("city", citySlug(o.city));
    if (o.area) q = q.eq("area_slug", citySlug(o.area));
    const { data, error } = await q.order("posted_on", { ascending: false }).order("created_at", { ascending: false }).limit(o.limit || 4);
    if (error) { if (!tableMissing(error)) console.error("[social] load failed:", error.message); return []; }
    const ids = [...new Set((data || []).map((r: any) => r.guide_id).filter(Boolean))];
    const { data: gs } = ids.length ? await db.from("guide_pages").select("id,title,city,slug").in("id", ids).eq("status", "live") : { data: [] as any[] };
    const guides = new Map((gs || []).map((g: any) => [g.id, { title: String(g.title || "the guide"), href: `/${g.city}/guides/${g.slug}` }]));
    return (data || []).map((r: any) => ({
      id: r.id, platform: PLATFORMS[r.platform] ? r.platform : "other", url: r.url || "", caption: r.caption || "", image: r.image || "", imageSm: r.image_sm || r.image || "", isVideo: !!r.is_video,
      postedOn: r.posted_on, city: r.city, areaSlug: r.area_slug || "", areaName: r.area_name || "", guide: guides.get(r.guide_id) || null,
    }));
  } catch (e: any) { console.error("[social] load failed:", e?.message || e); return []; }
}

/** The home page row hides itself when the newest post is this old, so a site never looks abandoned. */
export const STALE_DAYS = 75;
export const isStale = (posts: SocialPost[]) => !posts.length || Date.now() - new Date(posts[0].postedOn + "T12:00:00Z").getTime() > STALE_DAYS * 864e5;

/** Three or more recent posts: enough to open the home page with. */
export const postsLead = (posts: SocialPost[]) => posts.filter((p) => !isStale([p])).length >= 3; // posts-first-v1

/** "5 minutes ago". Lives here, not in the .astro page, because dividing inside a template string breaks Astro's compiler there. */
export function timeAgo(t: string): string {
  const mins = Math.round((Date.now() - Date.parse(t)) / 60000), hours = Math.round(mins / 60), days = Math.round(hours / 24);
  const say = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"} ago`;
  return mins < 2 ? "just now" : mins < 60 ? say(mins, "minute") : hours < 48 ? say(hours, "hour") : say(days, "day");
}

