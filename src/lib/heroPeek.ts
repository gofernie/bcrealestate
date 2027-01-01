// hero-peek-v1: every illustrated hero banner can hide up to 6 photos. They stay hidden on load; each slice of the
// banner strip opens its photo under the mouse and closes again when the mouse leaves it. Phones keep the drawing.
// Photos come from the admin (hero_photos table, one set per page key) and fall back to listing photos.
import { createClient } from "@supabase/supabase-js";
import { focusKey } from "./siteFocus";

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
  const k = `${focusKey()}city|${c}`; // site-focus-v1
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
    const ak = `${focusKey()}areas|${c}`;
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
.hero-peek span{position:relative;overflow:hidden;clip-path:circle(0% at var(--x,50%) var(--y,50%));transition:clip-path .9s cubic-bezier(.25,.75,.25,1)}
.hero-peek img{width:100%;height:100%;object-fit:cover;display:block}
.hero-peek span.is-open{clip-path:circle(150% at var(--x,50%) var(--y,50%))}
.hero-peek span.is-open{pointer-events:auto}
.hero-peek a.hp-go{display:block;width:100%;height:100%;cursor:pointer}
.hero-peek em{position:absolute;left:6px;bottom:5px;max-width:calc(100% - 12px);font:600 11px/1.25 system-ui,sans-serif;font-style:normal;color:#fff;background:rgba(0,0,0,.55);padding:3px 7px;border-radius:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.hero-peek span:has(small) em{bottom:24px}
.hero-peek span:not(.is-ready) em,.hero-peek span:not(.is-ready) small,.hero-peek span:not(.is-ready) a.hp-go{visibility:hidden}
.hero-peek small{position:absolute;right:6px;bottom:5px;font:500 10px/1.2 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.45);padding:2px 6px;border-radius:4px;pointer-events:auto}
.hero-peek small a{color:#fff;text-decoration:none}
.hero-peek .hp-zoom{position:absolute;top:8px;right:8px;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font:600 17px/1 system-ui,sans-serif;cursor:zoom-in;pointer-events:none;opacity:0;transition:opacity .2s}
.hero-peek span.is-open.is-ready .hp-zoom{opacity:1;pointer-events:auto}
.hero-peek .hp-zoom:hover{background:rgba(0,0,0,.75)}
.hero-peek span:not(:has(a.hp-go)) img{cursor:zoom-in}
.hp-box{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:4vh 4vw;background:rgba(10,12,14,.88);opacity:0;transition:opacity .2s}
.hp-box.on{opacity:1}
.hp-box figure{margin:0;position:relative;max-width:92vw;max-height:88vh;opacity:0;transition:opacity .18s}
.hp-box figure.on{opacity:1}
.hp-box::before{content:"";position:fixed;top:50%;left:50%;width:34px;height:34px;margin:-17px 0 0 -17px;box-sizing:border-box;border:3px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;opacity:0}
.hp-box.is-slow::before{opacity:1;animation:hp-spin .8s linear infinite}
@keyframes hp-spin{to{transform:rotate(360deg)}}
.hp-box img{display:block;max-width:92vw;max-height:84vh;width:auto;height:auto;border-radius:4px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.hp-box figcaption{margin-top:8px;font:500 12px/1.3 system-ui,sans-serif;color:rgba(255,255,255,.75)}
.hp-box figcaption a{color:#fff}
.hp-box .hp-x{position:fixed;top:14px;right:18px;width:42px;height:42px;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font:400 28px/1 system-ui,sans-serif;cursor:pointer}
.hp-box .hp-x:hover{background:rgba(255,255,255,.25)}
@media (max-width:1100px){.hero-peek span:nth-child(n+5){display:none}}
@media (hover:none){.hero-peek{display:none}}
@media (prefers-reduced-motion:reduce){.hero-peek span{transition:none}}
</style>`;

const JS = `<script>
(function(){document.querySelectorAll("[data-hero-peek]:not([data-peek-ready])").forEach(function(peek){peek.setAttribute("data-peek-ready","1");
var hero=peek.closest("section")||peek.parentElement;if(!hero)return;
var tiles=[].slice.call(peek.children),open=null,loaded=false,last=null;
var local=/^(localhost|127\\.0\\.0\\.1)$|\\.localhost$/.test(location.hostname),dpr=Math.min(2,window.devicePixelRatio||1);
function fit(raw,w,h){if(/^https:\\/\\/images\\.unsplash\\.com\\//.test(raw))return raw.replace(/&w=\\d+&h=\\d+/,"&w="+w+"&h="+h);
var cdn=/^https:\\/\\/cdn\\.repliers\\.io\\//.test(raw);
if(!local&&(cdn||/\\.supabase\\.co\\//.test(raw)))return "/.netlify/images?url="+encodeURIComponent(raw)+"&w="+w+"&h="+h+"&fit=cover&fm=webp&q=80";
if(cdn)return raw+(raw.indexOf("?")>-1?"&":"?")+"class="+(w<=900?"medium":"large");return raw;}
function load(){if(loaded)return;loaded=true;peek.querySelectorAll("img[data-src]").forEach(function(img){var r=img.parentNode.getBoundingClientRect();if(!r.width)return;
var k=Math.max(1.5,dpr),w=Math.min(1600,Math.max(480,Math.ceil(r.width*k/40)*40)),h=Math.min(1200,Math.ceil(w*r.height/r.width/10)*10);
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
/* hero-peek-lightbox-v1: the expand button (or a click on a photo with no link) opens the photo large */
function big(raw){if(/^https:\\/\\/images\\.unsplash\\.com\\//.test(raw))return raw.replace(/&w=\\d+&h=\\d+/,"&w=2000");var cdn=/^https:\\/\\/cdn\\.repliers\\.io\\//.test(raw);
if(!local&&(cdn||/\\.supabase\\.co\\//.test(raw)))return "/.netlify/images?url="+encodeURIComponent(raw)+"&w=2000&fm=webp&q=82";if(cdn)return raw+(raw.indexOf("?")>-1?"&":"?")+"class=large";return raw;}
var bigs={};function fetchBig(im){var raw=im.getAttribute("data-src")||im.src;if(!bigs[raw]){bigs[raw]=new Image();bigs[raw].src=big(raw);}return bigs[raw];}
peek.addEventListener("pointerover",function(e){var z=e.target.closest&&e.target.closest(".hp-zoom");if(z){var i=z.closest("span").querySelector("img");if(i)fetchBig(i);}}); // start the large photo as the mouse reaches the button
function zoom(t){var im=t.querySelector("img");if(!im)return;var box=document.createElement("div");box.className="hp-box";box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Photo");
var cr=t.querySelector("small"),go=t.querySelector("a.hp-go");box.innerHTML='<button class="hp-x" type="button" aria-label="Close">&times;</button><figure><img alt=""/><figcaption></figcaption></figure>';
/* one-zoom-v1: the photo appears once, at its full size. It used to show the small strip photo first and then jump to the large one. */
var bi=box.querySelector("img"),fig=box.querySelector("figure"),hi=fetchBig(im);function show(u){bi.src=u;(bi.decode?bi.decode():Promise.resolve()).catch(function(){}).then(function(){clearTimeout(slow);box.classList.remove("is-slow");fig.classList.add("on");});}
var slow=setTimeout(function(){box.classList.add("is-slow");},350);if(hi.complete&&hi.naturalWidth)show(hi.src);else{hi.addEventListener("load",function(){show(hi.src);},{once:true});hi.addEventListener("error",function(){show(im.currentSrc||im.src);},{once:true});if(hi.complete&&!hi.naturalWidth&&hi.src)show(im.currentSrc||im.src);}
var cap=box.querySelector("figcaption");if(cr)cap.innerHTML=cr.innerHTML;if(go){var l=document.createElement("a");l.href=go.href;l.textContent=(cr?"  \\u00b7  ":"")+(go.getAttribute("aria-label")||"View listing")+" \\u2192";l.style.marginLeft="6px";cap.appendChild(l);}
function close(){box.classList.remove("on");document.removeEventListener("keydown",key);setTimeout(function(){box.remove();},200);}
function key(e){if(e.key==="Escape")close();}
box.addEventListener("click",function(e){if(e.target===box||e.target.closest(".hp-x"))close();});document.addEventListener("keydown",key);
document.body.appendChild(box);requestAnimationFrame(function(){box.classList.add("on");});box.querySelector(".hp-x").focus();shut();}
peek.addEventListener("click",function(e){var z=e.target.closest&&e.target.closest(".hp-zoom");var sp=e.target.closest&&e.target.closest("span");
if(z||(sp&&e.target.tagName==="IMG"&&!e.target.closest("a"))){e.preventDefault();e.stopPropagation();zoom(z?z.closest("span"):sp);}});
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
    urls.map((u, i) => `<span>${wrap(i, `<img alt="" decoding="async" data-src="${esc(sized(u))}"/>`)}${credit(i)}<button class="hp-zoom" type="button" aria-label="View larger" title="View larger">&#10530;</button></span>`).join("") + "</div>" + JS;
}
