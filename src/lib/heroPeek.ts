// hero-peek-v1: every illustrated hero banner can hide up to 6 photos. They stay hidden on load; each slice of the
// banner strip opens its photo under the mouse and closes again when the mouse leaves it. Phones keep the drawing.
// Photos come from the admin (hero_photos table, one set per page key) and fall back to listing photos.
import { createClient } from "@supabase/supabase-js";

export const HERO_PEEK_MAX = 6;

const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
// hero-links-v1: a photo can link somewhere - a listing (opens the listing sheet) or one of the site's own pages
export type PeekPhoto = string | { url: string; credit?: string; href?: string; mls?: string; link?: string; label?: string };
const memo = new Map<string, { exp: number; urls: any[] }>();

/** Page keys: "page:about", "page:areas", "page:buildings", "page:guides", "page:market", "area:<slug>", "type:<slug>". */
export async function getHeroPhotos(siteId: string | null | undefined, pageKey: string): Promise<PeekPhoto[]> {
  if (!siteId || !pageKey) return [];
  const k = `${siteId}|${pageKey}`;
  const hit = memo.get(k);
  if (hit && hit.exp > Date.now()) return hit.urls;
  try {
    const { data, error } = await sb.from("hero_photos").select("photos").eq("site_id", siteId).eq("page_key", pageKey).maybeSingle();
    if (error) return []; // table missing (migration not run yet): fall back quietly
    const urls: PeekPhoto[] = (Array.isArray(data?.photos) ? data!.photos : [])
      .map((p: any) => (p && typeof p === "object" && (p.credit || p.mls || p.link)
        ? { url: String(p.url || ""), ...(p.credit ? { credit: String(p.credit), href: String(p.href || "") } : {}), ...(p.mls ? { mls: String(p.mls) } : {}), ...(p.link ? { link: String(p.link) } : {}), ...(p.label ? { label: String(p.label) } : {}) }
        : String(p?.url || p || "")))
      .filter((p: any) => (typeof p === "string" ? p : p.url)).slice(0, HERO_PEEK_MAX);
    memo.set(k, { exp: Date.now() + 60_000, urls });
    if (memo.size > 500) memo.delete(memo.keys().next().value as string);
    return urls;
  } catch {
    return [];
  }
}

const normalize = (url: any) => {
  const v = String(url || "").trim();
  if (!v) return "";
  if (/^https?:\/\//.test(v)) return v;
  if (v.startsWith("/")) return `https://cdn.repliers.io${v}`;
  if (v.startsWith("vreb/")) return `https://cdn.repliers.io/${v}`;
  return v;
};

/** Up to 6 distinct listing photos, skipping land. Accepts listing_rows or Repliers-shaped listings. */
export function listingPhotos(listings: any[] | null | undefined, max = HERO_PEEK_MAX): PeekPhoto[] {
  const out: PeekPhoto[] = [];
  const seen = new Set<string>();
  for (const l of (listings || []).slice(0, 80)) {
    if (out.length >= max) break;
    if (/^(land|lots?|vacant land)$/i.test(String(l?.normalized_type || l?.property_type || "").trim())) continue;
    const f = Array.isArray(l?.images) ? l.images[0] : null;
    const u = normalize(l?.image_url || (typeof f === "string" ? f : f?.url || f?.highRes || f?.mediumRes));
    if (!u || /placehold\.co/i.test(u) || seen.has(u)) continue;
    seen.add(u);
    const mls = String(l?.mls_number || l?.mlsNumber || l?.listing_id || "").replace(/[^A-Za-z0-9]/g, "");
    out.push(mls ? { url: u, mls, label: listingLabel(l) } : u);
  }
  return out;
}

export function listingLabel(l: any): string {
  const a = l?.address;
  const street = typeof a === "string" ? a.split(",")[0] : [a?.streetNumber, a?.streetName, a?.streetSuffix].filter(Boolean).join(" ");
  const price = Number(l?.price || l?.listPrice || 0);
  return [price ? "$" + Math.round(price).toLocaleString("en-CA") : "", String(street || "").trim()].filter(Boolean).join(" · ").slice(0, 70);
}

/** City-wide fallback for pages with no listings of their own (About, Guides, Market Intel...). */
export async function cityListingPhotos(city: string): Promise<PeekPhoto[]> {
  const c = String(city || "").trim().toLowerCase();
  if (!c) return [];
  const k = `city|${c}`;
  const hit = memo.get(k);
  if (hit && hit.exp > Date.now()) return hit.urls;
  try {
    const { data } = await sb.from("listing_rows").select("image_url, normalized_type, mls_number, address, price")
      .in("normalized_city", Array.from(new Set([c, c.replace(/-/g, " ")])))
      .eq("status", "A").not("image_url", "is", null)
      .order("price", { ascending: false }).limit(40);
    const rows = (data || []).filter((r: any) => !/land|lot/i.test(String(r?.normalized_type || "")));
    const urls = listingPhotos(rows.filter((_: any, i: number) => i % 3 === 0).concat(rows), HERO_PEEK_MAX); // spread across prices, not just the top
    memo.set(k, { exp: Date.now() + 10 * 60_000, urls });
    return urls;
  } catch {
    return [];
  }
}

/** hero-links-v2: for pages without a listing sheet, point each listing photo at its own area page with the listing open
 * (/city/area?mls=...). One small lookup, only when a banner shows listing photos; area list remembered for 10 minutes. */
export async function linkListingsToAreas(items: PeekPhoto[], city: string): Promise<PeekPhoto[]> {
  const c = String(city || "").trim().toLowerCase().replace(/\s+/g, "-");
  const need = items.filter((p: any) => p && typeof p === "object" && p.mls && !p.link) as any[];
  if (!c || !need.length) return items;
  try {
    const keys = Array.from(new Set([c, c.replace(/-/g, " ")]));
    const ak = `areas|${c}`;
    let areas: any[] = memo.get(ak)?.exp! > Date.now() ? memo.get(ak)!.urls : [];
    if (!areas.length) {
      const { data } = await sb.from("area_boundaries").select("area_slug,area_name").in("city", keys);
      areas = (data || []).filter((a: any) => a.area_slug).sort((a: any, b: any) => String(b.area_name || "").length - String(a.area_name || "").length);
      memo.set(ak, { exp: Date.now() + 10 * 60_000, urls: areas });
    }
    const { data: rows } = await sb.from("listing_rows").select("mls_number,normalized_area,area").in("mls_number", need.map((p) => p.mls));
    const areaOf = new Map<string, string>((rows || []).map((r: any) => [String(r.mls_number), String(r.normalized_area || r.area || "").toLowerCase()]));
    return items.map((p: any) => {
      if (!p || typeof p !== "object" || !p.mls || p.link) return p;
      const raw = areaOf.get(p.mls) || "";
      const hit = raw && areas.find((a: any) => raw.includes(String(a.area_name || "").toLowerCase()) || raw.includes(String(a.area_slug).replace(/-/g, " ")));
      return { ...p, link: `/${c}${hit ? "/" + hit.area_slug : ""}?mls=${encodeURIComponent(p.mls)}` };
    });
  } catch {
    return items;
  }
}

/** Uploaded photos win; otherwise the fallback. Needs at least 3 photos to show anything. */
export function pickHeroPhotos(uploaded: PeekPhoto[], fallback: PeekPhoto[]): PeekPhoto[] {
  const list = uploaded.length ? uploaded : fallback;
  return list.length >= 3 ? list.slice(0, HERO_PEEK_MAX) : [];
}

const CSS = `<style>
.hero-peek{position:absolute;inset:0;z-index:2;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;pointer-events:none}
.hero-peek span{position:relative;overflow:hidden;clip-path:circle(0% at var(--x,50%) var(--y,50%));transition:clip-path .6s cubic-bezier(.2,.8,.2,1)}
.hero-peek img{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.14);transition:transform .8s cubic-bezier(.2,.8,.2,1)}
.hero-peek span.is-open{clip-path:circle(150% at var(--x,50%) var(--y,50%))}
.hero-peek span.is-open img{transform:none}
.hero-peek span.is-open{pointer-events:auto}
.hero-peek a.hp-go{display:block;width:100%;height:100%;cursor:pointer}
.hero-peek em{position:absolute;left:6px;bottom:5px;max-width:calc(100% - 12px);font:600 11px/1.25 system-ui,sans-serif;font-style:normal;color:#fff;background:rgba(0,0,0,.55);padding:3px 7px;border-radius:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.hero-peek span:has(small) em{bottom:24px}
.hero-peek span:not(.is-ready) em,.hero-peek span:not(.is-ready) small,.hero-peek span:not(.is-ready) a.hp-go{visibility:hidden}
.hero-peek small{position:absolute;right:6px;bottom:5px;font:500 10px/1.2 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.45);padding:2px 6px;border-radius:4px;pointer-events:auto}
.hero-peek small a{color:#fff;text-decoration:none}
@media (max-width:1100px){.hero-peek span:nth-child(n+5){display:none}}
@media (hover:none){.hero-peek{display:none}}
@media (prefers-reduced-motion:reduce){.hero-peek span,.hero-peek img{transition:none;transform:none}}
</style>`;

const JS = `<script>
(function(){document.querySelectorAll("[data-hero-peek]:not([data-peek-ready])").forEach(function(peek){peek.setAttribute("data-peek-ready","1");
var hero=peek.closest("section")||peek.parentElement;if(!hero)return;
var tiles=[].slice.call(peek.children),open=null,loaded=false,last=null;
var local=/^(localhost|127\\.0\\.0\\.1)$|\\.localhost$/.test(location.hostname),dpr=Math.min(2,window.devicePixelRatio||1);
function fit(raw,w,h){if(/^https:\\/\\/images\\.unsplash\\.com\\//.test(raw))return raw.replace(/&w=\\d+&h=\\d+/,"&w="+w+"&h="+h);
var cdn=/^https:\\/\\/cdn\\.repliers\\.io\\//.test(raw);
if(!local&&(cdn||/\\.supabase\\.co\\//.test(raw)))return "/.netlify/images?url="+encodeURIComponent(raw)+"&w="+w+"&h="+h+"&fit=cover&fm=webp&q=74";
if(cdn)return raw+(raw.indexOf("?")>-1?"&":"?")+"class="+(w<=420?"small":"medium");return raw;}
function load(){if(loaded)return;loaded=true;peek.querySelectorAll("img[data-src]").forEach(function(img){var r=img.parentNode.getBoundingClientRect();if(!r.width)return;
var w=Math.min(1600,Math.ceil(r.width*dpr/40)*40),h=Math.min(1200,Math.ceil(r.height*dpr/40)*40);
var sp=img.closest("span");img.addEventListener("load",function(){if(img.naturalWidth&&sp)sp.classList.add("is-ready");},{once:true});img.src=fit(img.getAttribute("data-src"),w,h);});}
function at(t,e){var r=t.getBoundingClientRect();t.style.setProperty("--x",(e.clientX-r.left)+"px");t.style.setProperty("--y",(e.clientY-r.top)+"px");}
function shut(){if(!open)return;if(last)at(open,last);open.classList.remove("is-open");open=null;}
hero.addEventListener("pointerenter",function(e){if(e.pointerType!=="touch")load();});
hero.addEventListener("pointermove",function(e){if(e.pointerType==="touch")return;last=e;var r=peek.getBoundingClientRect();
if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right){shut();return;}
var vis=tiles.filter(function(t){return getComputedStyle(t).display!=="none";});if(!vis.length)return;
var t=vis[Math.min(vis.length-1,Math.max(0,Math.floor((e.clientX-r.left)/r.width*vis.length)))];if(t===open)return;
shut();at(t,e);open=t;var im=t.querySelector("img"),go=function(){if(open===t&&im&&im.naturalWidth){t.classList.add("is-ready");t.classList.add("is-open");}};
if(im&&!(im.complete&&im.naturalWidth)){load();(im.decode?im.decode():Promise.reject()).then(go,function(){im.addEventListener("load",go,{once:true});});}else go();});
hero.addEventListener("pointerleave",shut);
/* hero-peek-preload-v1: on mouse devices, fetch the (small, tile-sized) photos quietly a few seconds after the page has loaded,
   so the first hover is as smooth as the second. Phones never fetch them. */
if(window.matchMedia&&matchMedia("(hover:hover) and (pointer:fine)").matches){var idle=function(){(window.requestIdleCallback||function(f){setTimeout(f,1)})(function(){if(!loaded){peek.querySelectorAll("img[data-src]").forEach(function(i){i.fetchPriority="low";});load();}});};
if(document.readyState==="complete")setTimeout(idle,2500);else addEventListener("load",function(){setTimeout(idle,2500);},{once:true});}
peek.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a.hp-go[data-mls]");if(!a)return;var m=a.getAttribute("data-mls");
if(typeof window.__lhLoadModal!=="function")return;e.preventDefault();shut();
window.__lhLoadModal().then(function(){if(typeof window.__openListingById==="function")window.__openListingById(m);else location.href=a.href;});});});})();
</script>`;

// hero-peek-sharp-v1: the browser asks for each photo at its tile's real size (x screen density) when the mouse first
// arrives, so it isn't shrinking a big photo itself - that shrinking is what makes railings and siding shimmer (moire).
const sized = (raw: string) => raw;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** HTML to append inside a .type-hero__art element (it is absolutely positioned over the drawing). */
export function heroPeekHtml(items: PeekPhoto[]): string {
  if (!items.length) return "";
  const urls = items.map((p) => (typeof p === "string" ? p : p.url));
  const wrap = (i: number, img: string) => {
    const p: any = items[i];
    if (!p || typeof p !== "object") return img;
    if (p.mls) return `<a class="hp-go" href="${esc(p.link && /^\/[^/]/.test(p.link) ? p.link : "/?mls=" + encodeURIComponent(p.mls))}" data-mls="${esc(p.mls)}" aria-label="${esc(p.label || "View listing")}">${img}</a><em>${esc(p.label || "View listing")} →</em>`;
    if (p.link && /^\/[^/]/.test(p.link)) return `<a class="hp-go" href="${esc(p.link)}">${img}</a><em>${esc(p.label || "Read more")} →</em>`;
    return img;
  };
  const credit = (i: number) => { const p: any = items[i]; return p && typeof p === "object" && p.credit ? `<small>Photo: <a href="${esc(p.href || "https://unsplash.com")}?utm_source=locus&utm_medium=referral" target="_blank" rel="noopener">${esc(p.credit)}</a> / <a href="https://unsplash.com/?utm_source=locus&utm_medium=referral" target="_blank" rel="noopener">Unsplash</a></small>` : ""; };
  return CSS + `<div class="hero-peek" data-hero-peek>` +
    urls.map((u, i) => `<span>${wrap(i, `<img alt="" decoding="async" data-src="${esc(sized(u))}"/>`)}${credit(i)}</span>`).join("") + "</div>" + JS;
}
