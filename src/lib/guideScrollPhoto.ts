// guide-scroll-photo-v2: the scroll photo breaks the guide into two halves at the heading nearest the middle.
// It sits between them at full container width, and the side photos are split between the halves,
// so a side photo never sits beside it. Without a scroll photo the layout is the same single block as before.
const e = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `<style>.guide-isc{position:relative;height:75vh;width:100%;margin:1rem 0 3.5rem;clip-path:inset(0 round 14px)}.guide-isc-inner{position:fixed;top:0;left:0;width:100%;height:100vh;height:100lvh;display:grid;place-items:center;background:#5b6b78}.guide-isc-inner img{position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none;object-fit:cover;margin:0;border-radius:0}.guide-isc-shade{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,.05),rgba(0,0,0,.45))}.guide-isc-copy{position:relative;text-align:center;padding:0 1.5rem;max-width:36rem}.guide-isc-copy h3{color:#fff!important;font-family:"Instrument Serif",serif;font-size:clamp(2rem,6vw,3.5rem);line-height:1.05;margin:0 0 .5rem;text-shadow:0 2px 16px rgba(0,0,0,.5)}.guide-isc-copy p{color:#fff!important;margin:0 0 1.25rem;text-shadow:0 1px 8px rgba(0,0,0,.5)}.guide-isc-copy a{display:inline-block;padding:.75rem 1.5rem;border-radius:999px;background:var(--accent,#2f5d50);color: var(--on-accent, #fff)!important;text-decoration:none!important;font-weight:600}@media (max-width:760px){.guide-isc{height:100svh;width:100vw;margin:2rem calc(50% - 50vw);clip-path:inset(0)}}</style>`;

function layout(body: string, aside: string[]): string {
  return `<div class="guide-layout"><div class="guide-body" style="max-width:760px;">${body}</div>${aside.length ? `<aside class="guide-aside">${aside.join("")}</aside>` : ""}</div>`;
}

export function guideLayoutHtml(bodyHtml: string, asideFigs: string[], page: any, tail = ""): string {
  const aside = Array.isArray(asideFigs) ? asideFigs : [];
  if (!page?.interscroller_img) return layout(bodyHtml + tail, aside);
  const heads = [...bodyHtml.matchAll(/<h2[\s>]/gi)].map((m) => m.index as number).filter((i) => i > 0);
  if (!heads.length) return layout(bodyHtml + tail, aside);
  const mid = bodyHtml.length / 2;
  const cut = heads.reduce((a, b) => Math.abs(b - mid) < Math.abs(a - mid) ? b : a);
  const before = bodyHtml.slice(0, cut), after = bodyHtml.slice(cut);
  // side photos: follow where the matching inline photos fall; otherwise split by text length
  const figRe = /<figure class="guide-photo"/g;
  const inBody = (bodyHtml.match(figRe) || []).length;
  let n = inBody === aside.length ? (before.match(figRe) || []).length : Math.round(aside.length * (cut / bodyHtml.length));
  n = Math.max(0, Math.min(aside.length, n));
  const copy = (page.interscroller_title ? `<h3>${e(page.interscroller_title)}</h3>` : "") + (page.interscroller_sub ? `<p>${e(page.interscroller_sub)}</p>` : "") + (page.interscroller_href ? `<a href="${e(page.interscroller_href)}">${e(page.interscroller_cta || "Take a look")}</a>` : "");
  const isc = `${CSS}<section class="guide-isc" aria-label="${e(page.interscroller_title || page.interscroller_alt || "Photo")}"><div class="guide-isc-inner"><picture>${page.interscroller_img_mobile ? `<source media="(orientation: portrait)" srcset="${e(page.interscroller_img_mobile)}">` : ""}<img src="${e(page.interscroller_img)}" alt="${e(page.interscroller_alt)}" loading="lazy" decoding="async"></picture><div class="guide-isc-shade"></div>${copy ? `<div class="guide-isc-copy">${copy}</div>` : ""}</div></section>`;
  return layout(before, aside.slice(0, n)) + isc + layout(after + tail, aside.slice(n));
}
