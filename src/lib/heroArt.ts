import { palette, styledScene, risoInks } from "./heroStyles"; // banner-style-v1, fernie-styles-v1
import { injectLandmarks, pickLandmarks } from "./landmarks"; // landmarks-v1
import { isIslandPlace, islandBanner } from "./islandScenes"; // island-scenes-v1
// hero-art-v1: wide flat illustration for type/area page banners, in the Local News card style (soft monotone sky, sun, hills, ink-outlined buildings).
// Pure string SVG. Kind picks the scene; the hue drifts per kind so pages feel related but distinct.
const hsl = (h: number, s: number, l: number) => {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
};
/* colour-mode-v1: vibrant and original modes may go past the muted 60% saturation ceiling */
const mixHex = (a: string, b: string, t: number) => { const p = (c: string) => { const n = parseInt(String(c).replace("#", ""), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }; const x = p(a), y = p(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const satCap = (sat: number) => (sat > 2.2 ? 88 : 60);
const HUE: Record<string, number> = { house: 32, townhouse: 205, condo: 222, mobile: 165, lot: 88, acreage: 60, waterfront: 195, area: 175, guides: 140, about: 24, market: 212 };

export function heroArtKind(type: string, label = "") {
  const t = `${type} ${label}`.toLowerCase();
  if (/mobile|manufactured/.test(t)) return "mobile";
  if (/town|row/.test(t)) return "townhouse";
  if (/condo|apartment/.test(t)) return "condo";
  if (/acreage|farm|rural/.test(t)) return "acreage";
  if (/lot|land/.test(t)) return "lot";
  if (/water|ocean|lake/.test(t)) return "waterfront";
  if (/house|home|single|detached/.test(t)) return "house";
  return "area";
}

export const heroArtBg = (kind: string, hue?: number, sat = 1) => hsl(hue ?? HUE[kind] ?? 175, Math.min(satCap(sat), 16 * sat), 94);
// ground-tone-v1: each page's ground (and its stats band) gets its own depth of the brand colour, from deep to mid-dark
const inkTone = (kind: string, seed = 0) => { const k = ((seed * 2246822519) ^ [...kind].reduce((t, c) => t * 37 + c.charCodeAt(0), 11)) >>> 0; return { l: 46 + (k % 13), s: 0.55 + ((k >>> 5) % 7) / 20 }; }; // ground-soft-v1: lighter, calmer ground (was l 17-35)
export const heroArtInk = (kind: string, hue?: number, sat = 1, seed = 0, exact?: string) => { if (exact) return exact; const t = inkTone(kind, seed); return hsl(hue ?? HUE[kind] ?? 175, Math.min(satCap(sat), 26 * sat * t.s), t.l); };

// brand-tint-v1: banners take their colour from the agent's brand colour (muted), shifted a few degrees per page for variety.
// No brand colour, or a near-grey one (black/white logos): warm greys.
export function brandTone(accent: string | null | undefined, vary = 0, mode: string | null | undefined = "muted") {
  // colour-mode-v1: muted (default) keeps the soft look; vibrant is richer; original puts the exact entered colour on the ground and outlines
  const cm = String(mode || "muted").toLowerCase();
  const m = String(accent || "").trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return { hue: 36, sat: 0.3 };
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.15 || d < 0.06) return cm === "original" ? { hue: 36, sat: 0.3, exact: "#" + m[1].toLowerCase() } : { hue: 36, sat: 0.3 };
  let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  // brand-tint-v2: hue taken exactly from the agent's colour (no shift); sat carries how colourful the brand is (1 = our base muted level)
  void vary;
  if (cm === "vibrant" || cm === "original") return { hue: Math.round(h), sat: Math.max(2.6, Math.min(4.2, s * 4.2)), exact: cm === "original" ? "#" + m[1].toLowerCase() : undefined };
  return { hue: Math.round(h), sat: Math.max(1, Math.min(2.2, s * 2.4)) };
}

// area-art-v1: each area gets a fixed muted tint picked from its name, and a scene that matches its own description
const AREA_HUES = [175, 205, 32, 262, 145, 12, 190, 48];
export function areaArt(name: string, text = "") {
  const n = String(name || "").toLowerCase();
  let h = 0; for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  const hue = AREA_HUES[h % AREA_HUES.length];
  const t = `${n} ${String(text || "").toLowerCase()}`;
  const kind = /waterfront|oceanfront|beachfront|\bbeach(es)?\b|seaside|marina|lakefront|lakeside|on the water/.test(t) ? "waterfront" /* scene-tight-v1: a view of the water alone ("ocean views", "coastal") no longer means a shoreline scene */
    : /acreage|rural|farm|hobby farm|country/.test(t) ? "acreage"
    : /downtown|condo|high-rise|highrise|urban core|city centre|city center/.test(t) ? "condo"
    : "area";
  return { kind, hue, seed: h };
}

export function heroArt(kind: string, seed = 0, hue?: number, sat = 1, place = "", areaSlug = "", exact?: string, pal?: any /* palette-v1: full complementary palette from the brand colour */) {
  const h = hue ?? HUE[kind] ?? 175;
  // tones-v1: one hue, a spread of tones; each page shuffles which tone the main shapes get and nudges lightness, so pages differ
  let ts = (seed * 40503 + [...kind].reduce((t, c) => t * 33 + c.charCodeAt(0), 5)) >>> 0;
  const tr = () => { ts = (ts * 1103515245 + 12345) >>> 0; return (ts >>> 8) / 16777216; };
  const S = (v: number) => Math.min(satCap(sat), v * sat);
  let bg = hsl(h, S(16), 94), ink = heroArtInk(kind, h, sat, seed, exact), hillTone = hsl(h, S(14), 87);
  if (pal) { bg = pal.sky; hillTone = pal.ridges[0]; }
  const toneSet = [hsl(h, S(14), 86 - Math.round(tr() * 4)), hsl(h, S(20), 72 + Math.round(tr() * 6)), hsl(h, S(26), 56 + Math.round(tr() * 8)), hsl(h, S(30), 42 + Math.round(tr() * 8))];
  for (let i = toneSet.length - 1; i > 0; i--) { const j = Math.floor(tr() * (i + 1)); [toneSet[i], toneSet[j]] = [toneSet[j], toneSet[i]]; }
  let [pale, mid, deep] = toneSet; if (pal) { mid = pal.tree2; }
  const W = 1200, H = 300, G = 250; // ground line
  const __su = (() => { let q = (Math.abs(Math.round(seed)) * 2246822519 + 3266489917) >>> 0; const rr = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; }; const z = rr(); return { x: Math.round(z < 0.35 ? 110 + rr() * 320 : z < 0.6 ? 470 + rr() * 240 : 870 + rr() * 250), y: Math.round(44 + rr() * 62), r: Math.round(18 + rr() * 30) }; })(); /* sun-mix-v1 */
  const sunX = __su.x;
  const house = (x: number, y: number, w: number, fill: string) =>
    `<path d="M${x} ${y} V${y - w * .55} L${x + w / 2} ${y - w * .95} L${x + w} ${y - w * .55} V${y}Z" fill="${fill}" stroke="${ink}" stroke-width="2.5"/>` +
    `<rect x="${x + w * .4}" y="${y - w * .36}" width="${w * .2}" height="${w * .36}" fill="${ink}"/>` +
    `<rect x="${x + w * .12}" y="${y - w * .46}" width="${w * .16}" height="${w * .13}" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>` +
    `<rect x="${x + w * .72}" y="${y - w * .46}" width="${w * .16}" height="${w * .13}" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>`;
  const tree = (x: number, y: number, s = 1, fill = mid) =>
    `<rect x="${x - 2.5}" y="${y - 12 * s}" width="5" height="${12 * s}" fill="${ink}"/><path d="M${x} ${y - 58 * s} L${x + 18 * s} ${y - 12 * s} H${x - 18 * s}Z" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
  /* sun-glow-v1: the sun is a soft lit disc with a faint halo, not a flat circle */
  const sid = "sg" + Math.abs(Math.round(seed * 7919 + sunX + h * 131)) % 100000; /* palette-v1: hue in the id so two banners on one page never share a gradient */
  const sky = `<defs><radialGradient id="${sid}" cx=".42" cy=".38" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".55" stop-color="${pal ? mixHex(pal.sun, hillTone, 0.4) : hillTone}" stop-opacity="1"/><stop offset="1" stop-color="${hillTone}" stop-opacity=".85"/></radialGradient><radialGradient id="${sid}h"><stop offset=".45" stop-color="${hillTone}" stop-opacity=".35"/><stop offset="1" stop-color="${hillTone}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="${bg}"/><circle cx="${sunX}" cy="${__su.y}" r="${Math.round(__su.r * 2.2)}" fill="url(#${sid}h)"/><circle cx="${sunX}" cy="${__su.y}" r="${__su.r}" fill="url(#${sid})"/>`;
  // ground-vary-v2: every page gets its own rolling ground line (stable per page), rolling across the whole width with no flat runs;
  // dips stay above the stats band so the band always meets a curve
  let rs = (seed * 2654435761 + [...kind].reduce((t, c) => t * 31 + c.charCodeAt(0), 7)) >>> 0;
  const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  // ground-vary-v3: each page also gets its own hill width and height, so lines differ in character, not just position
  const stepMin = 120 + Math.round(rnd() * 140), stepVar = 80 + Math.round(rnd() * 180), amp = 0.55 + rnd() * 0.75;
  const roll = (base: number, hi: number, lo: number) => {
    const xs: number[] = []; for (let x = -8800; x < 1200; x += stepMin + rnd() * stepVar) xs.push(Math.round(x)); xs.push(1200);
    const ys = xs.map((_, i) => base + (i % 2 ? -(hi * amp + rnd() * 16) : -(lo + rnd() * 8)));
    let d = `M-9000 ${ys[0]} L${xs[0]} ${ys[0]}`;
    for (let i = 1; i < xs.length; i++) { const m = (xs[i] - xs[i - 1]) / 2; d += ` C${xs[i - 1] + m} ${ys[i - 1]} ${xs[i] - m} ${ys[i]} ${xs[i]} ${ys[i]}`; }
    return d;
  };
  const hills = `<path d="${roll(G - 30, 20, 4)} V${H} H-9000Z" fill="${hillTone}"/>`;
  // far-v1 (hero-v2 preview): faint far ridge, distant trees and a few birds across the left so the strip reads as one landscape
  // far-v2: fuller background - soft clouds, a far ridge with tree groves and tiny houses, a closer row of trees on the hills, two small flocks
  let farTone = hsl(h, S(10), 90), farTree = hsl(h, S(12), 81), midTree = hsl(h, S(16), 72);
  if (pal) { farTone = mixHex(pal.ridges[0], pal.sky, 0.55); farTree = mixHex(pal.tree2, pal.sky, 0.55); midTree = mixHex(pal.tree2, pal.sky, 0.3); }
  const tri = (x: number, y: number, sc: number, fill: string) => `<path d="M${x} ${Math.round(y - 58 * sc)} L${Math.round(x + 18 * sc)} ${y} H${Math.round(x - 18 * sc)}Z" fill="${fill}"/>`;
  const clouds = Array.from({ length: 7 }, () => { const x = Math.round(-3200 + tr() * 3800), y = Math.round(34 + tr() * 60), w = 40 + Math.round(tr() * 40); return `<g fill="#fff" opacity=".75"><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${Math.round(w * .32)}"/><ellipse cx="${x - Math.round(w * .45)}" cy="${y + 4}" rx="${Math.round(w * .5)}" ry="${Math.round(w * .24)}"/><ellipse cx="${x + Math.round(w * .2)}" cy="${y - Math.round(w * .18)}" rx="${Math.round(w * .45)}" ry="${Math.round(w * .3)}"/></g>`; }).join("");
  const groves = Array.from({ length: 10 }, () => { const cx = Math.round(-3400 + tr() * 4000), n = 3 + Math.floor(tr() * 4); return Array.from({ length: n }, (_, i) => tri(cx + i * Math.round(9 + tr() * 7), G - 44 - Math.round(tr() * 8), 0.3 + tr() * 0.22, farTree)).join(""); }).join("");
  const farHouses = Array.from({ length: 2 }, () => { const x = Math.round(-1300 + tr() * 1700), y = G - 46, w = 18 + Math.round(tr() * 8); return `<path d="M${x} ${y} V${y - w * .55} L${x + w / 2} ${y - w * .95} L${x + w} ${y - w * .55} V${y}Z" fill="${farTree}"/>`; }).join("");
  const flock = (cx: number, cy: number, n: number) => Array.from({ length: n }, (_, i) => { const x = cx + i * 18 + Math.round(tr() * 10), y = cy + Math.round((i % 2 ? 1 : -1) * tr() * 9) + i * 2, w = 5 + Math.round(tr() * 4); return `<path d="M${x - w} ${y - 3} Q${x - w / 2} ${y - 7} ${x} ${y} Q${x + w / 2} ${y - 7} ${x + w} ${y - 3}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" opacity=".4"/>`; }).join("");
  const birds = flock(Math.round(-1100 + tr() * 500), Math.round(50 + tr() * 30), 4 + Math.floor(tr() * 2)) + flock(Math.round(-350 + tr() * 500), Math.round(70 + tr() * 30), 3);
  // fernie-scene-v1: Fernie skyline behind the far ridge (accent-tinted) - ski hill with runs and lift on the left, the Three Sisters mid-frame
  const isFernie = /^fernie$/i.test(String(place || "").trim());
  const mtn = hsl(h, S(14), 82), sis = hsl(h, S(18), 76), ridgeFar = hsl(h, S(12), 86);
  const fernieMtns = !isFernie ? "" :
    `<path d="M-2300 190 L-2050 150 L-1900 165 L-1700 95 L-1580 120 L-1420 72 L-1250 110 L-1050 140 L-800 160 L-600 188 V300 H-2300Z" fill="${mtn}"/>` +
    `<path d="M-1730 110 L-1700 95 L-1668 112 L-1690 106 L-1712 116Z M-1455 92 L-1420 72 L-1385 95 L-1405 89 L-1425 99Z" fill="#fff" opacity=".9"/>` +
    `<g stroke="#fff" stroke-width="6" fill="none" opacity=".7" stroke-linecap="round"><path d="M-1430 84 Q-1470 140 -1500 196"/><path d="M-1410 84 Q-1390 140 -1400 198"/><path d="M-1365 96 Q-1325 150 -1312 192"/><path d="M-1705 106 Q-1730 150 -1748 194"/></g>` +
    `<line x1="-1620" y1="205" x2="-1440" y2="90" stroke="${ink}" stroke-width="2" opacity=".45"/>` +
    [[-1584, 182], [-1548, 159], [-1512, 136], [-1476, 113]].map(([x, y]) => `<circle cx="${x}" cy="${y + 6}" r="4" fill="${ink}" opacity=".45"/>`).join("") +
    `<path d="M40 186 L180 150 L320 165 L480 128 L700 160 L900 150 L1200 175 V300 H40Z" fill="${ridgeFar}"/>` +
    `<path d="M-560 192 L-460 150 L-400 160 L-330 75 L-310 100 L-285 60 L-262 100 L-238 80 L-200 140 L-120 158 L0 175 L80 192 V300 H-560Z" fill="${sis}"/>` +
    `<path d="M-345 95 L-330 75 L-316 92 L-328 88Z M-298 82 L-285 60 L-272 84 L-285 78Z M-250 96 L-238 80 L-226 98 L-238 93Z" fill="#fff" opacity=".9"/>`;
  const far = `<g class="far">${clouds}${fernieMtns}<path d="${roll(G - 62, 26, 6)} V${H} H-9000Z" fill="${farTone}"/>${groves}${farHouses}${birds}</g>`;
  const midTrees = `<g class="far">${Array.from({ length: 15 }, () => tri(Math.round(-3300 + tr() * 3900), G - 22 - Math.round(tr() * 10), 0.42 + tr() * 0.3, midTree)).join("")}</g>`;
  /* ground-gradient-v1: the foreground ground fades from the ink colour at its crest to a softer tint at the bottom edge, instead of a flat block */
  const gd = `${roll(G, 14, 3)} V${H} H-9000Z`;
  const gid = "hg" + Math.abs(Math.round(seed * 9973 + G + h * 137)) % 100000;
  const ground = `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${G - 24}" x2="0" y2="${H}"><stop offset="0" stop-color="${ink}"/><stop offset=".55" stop-color="${ink}" stop-opacity=".82"/><stop offset="1" stop-color="${ink}" stop-opacity=".5"/></linearGradient><radialGradient id="${gid}r" gradientUnits="userSpaceOnUse" cx="${W * .62}" cy="${G - 10}" r="${W * .55}"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><path d="${gd}" fill="url(#${gid})"/><path d="${gd}" fill="url(#${gid}r)"/>`;
  const land = { pale, mid, deep }; /* indy-colours-v1: buildings use fixed heritage palettes, independent of the accent; landscape stays accent-tinted */ const BLD = [["#c9b79c", "#7d8f86", "#a0645a"], ["#d3c6ad", "#b59a7a", "#9a5f55"], ["#c9b79c", "#7f93a0", "#a0645a"], ["#d3c6ad", "#6f8279", "#b0705a"]];
  let fg = "";
  { const BLD_OK = BLD.filter((_, i) => !((h >= 70 && h <= 170 && (i === 0 || i === 3)) || (h >= 180 && h <= 250 && i === 2))); /* indy-contrast-v1: skip palettes that blend with the accent */ const [pale, mid, deep] = (pal ? [pal.wallB, pal.wallC, pal.wallA] : BLD_OK[(seed + kind.length) % BLD_OK.length]); switch (kind) {
    case "house":
      fg = house(560, G, 120, deep) + house(720, G, 150, pale) + house(910, G, 110, mid) + tree(520, G + 2, 1.1) + tree(1060, G + 2, 1.3) + tree(1120, G + 2, .9);
      break;
    case "townhouse": {
      const x0 = 560, uw = 96;
      fg = Array.from({ length: 5 }, (_, i) => {
        const x = x0 + i * uw, fill = [deep, pale, mid, pale, deep][i];
        return `<rect x="${x}" y="${G - 130}" width="${uw}" height="130" fill="${fill}" stroke="${ink}" stroke-width="2.5"/><path d="M${x - 4} ${G - 130} L${x + uw / 2} ${G - 172} L${x + uw + 4} ${G - 130}Z" fill="${ink}"/>` +
          `<rect x="${x + 20}" y="${G - 104}" width="24" height="22" fill="${bg}" stroke="${ink}" stroke-width="1.5"/><rect x="${x + 54}" y="${G - 104}" width="24" height="22" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>` +
          `<rect x="${x + 36}" y="${G - 52}" width="24" height="52" fill="${ink}"/>`;
      }).join("") + tree(530, G + 2, 1.1) + tree(1080, G + 2, 1.2);
      break;
    }
    case "condo":
      fg = [[600, 110, 190, deep], [720, 140, 150, pale], [870, 96, 210, mid], [976, 120, 120, pale]].map(([x, w, ht, fill]) =>
        `<rect x="${x}" y="${G - (ht as number)}" width="${w}" height="${ht}" fill="${fill}" stroke="${ink}" stroke-width="2.5"/>` +
        Array.from({ length: Math.floor((ht as number) / 30) }, (_, r) => `<rect x="${(x as number) + 12}" y="${G - (ht as number) + 14 + r * 30}" width="${(w as number) - 24}" height="10" fill="${ink}" opacity=".35"/>`).join("")).join("") +
        tree(560, G + 2, 1) + tree(1130, G + 2, 1.2);
      break;
    case "mobile":
      fg = [[540, deep], [760, pale], [980, mid]].map(([x, fill]) =>
        `<rect x="${x}" y="${G - 60}" width="190" height="56" rx="4" fill="${fill}" stroke="${ink}" stroke-width="2.5"/><path d="M${(x as number) - 6} ${G - 60} H${(x as number) + 196}" stroke="${ink}" stroke-width="5"/>` +
        `<rect x="${(x as number) + 18}" y="${G - 46}" width="34" height="20" fill="${bg}" stroke="${ink}" stroke-width="1.5"/><rect x="${(x as number) + 70}" y="${G - 46}" width="34" height="20" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>` +
        `<rect x="${(x as number) + 138}" y="${G - 50}" width="24" height="46" fill="${ink}"/><rect x="${(x as number) + 128}" y="${G - 6}" width="44" height="6" fill="${ink}"/>`).join("") +
        tree(510, G + 2, 1.2) + tree(735, G + 2, .9) + tree(955, G + 2, 1) + tree(1180, G + 2, 1.1);
      break;
    case "lot":
      fg = `<path d="M560 ${G} L640 ${G - 46} H1000 L1080 ${G}Z" fill="${pale}" stroke="${ink}" stroke-width="2.5"/>` +
        [[640, G - 46], [1000, G - 46], [560, G], [1080, G]].map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x}" y2="${(y as number) - 58}" stroke="${ink}" stroke-width="4"/><path d="M${x} ${(y as number) - 58} h28 l-9 10 l9 10 h-28z" fill="${deep}"/>` /* big-pegs-v1 */).join("") +
        `<path d="M640 ${G - 46} L1000 ${G - 46}" stroke="${ink}" stroke-width="2" stroke-dasharray="8 8"/>` +
        `<rect x="790" y="${G - 88}" width="64" height="40" fill="${bg}" stroke="${ink}" stroke-width="2"/><rect x="818" y="${G - 48}" width="6" height="40" fill="${ink}"/><text x="822" y="${G - 62}" font-family="Georgia,serif" font-size="16" font-weight="700" fill="${ink}" text-anchor="middle">SOLD?</text>`.replace("SOLD?", "LOT") +
        tree(520, G + 2, 1.3) + tree(1110, G + 2, 1.1) + tree(1160, G + 2, 1.4);
      break;
    case "acreage":
      fg = `<path d="M480 ${G - 10} C640 ${G - 40} 820 ${G - 30} 1200 ${G - 50} H2200 V${G} H480Z" fill="${land.mid}"/>` +
        Array.from({ length: 7 }, (_, i) => `<path d="M${520 + i * 90} ${G - 6} q40 -16 80 -26" stroke="${land.deep}" stroke-width="3" fill="none" opacity=".6"/>`).join("") +
        `<rect x="880" y="${G - 120}" width="120" height="90" fill="${deep}" stroke="${ink}" stroke-width="2.5"/><path d="M866 ${G - 120} L940 ${G - 172} L1014 ${G - 120}Z" fill="${ink}"/><path d="M920 ${G - 30} V${G - 78} H960 V${G - 30}" fill="${bg}" stroke="${ink}" stroke-width="2"/><path d="M920 ${G - 78} L960 ${G - 30} M960 ${G - 78} L920 ${G - 30}" stroke="${ink}" stroke-width="2"/>` +
        `<rect x="1030" y="${G - 150}" width="30" height="120" rx="14" fill="${pale}" stroke="${ink}" stroke-width="2.5"/>` + tree(560, G - 8, 1.2) + tree(620, G - 12, .9) + tree(1150, G - 30, 1.3);
      break;
    case "waterfront":
      fg = `<rect x="-9000" y="${G - 20}" width="${W + 10000}" height="${H - G + 20}" fill="${pal ? pal.water[1] : land.mid}"/>` +
        [0, 1, 2].map((r) => `<path d="M-8800 ${G + r * 16} q30 -8 60 0${" t60 0".repeat(184)}" stroke="${bg}" stroke-width="2" fill="none" opacity=".55"/>`).join("") +
        `<path d="M520 ${G - 20} C620 ${G - 70} 820 ${G - 80} 1200 ${G - 70} H2200 V${G - 20}Z" fill="${ink}"/>` + house(700, G - 56, 110, deep) + house(860, G - 64, 130, pale) + tree(660, G - 50, 1) + tree(1040, G - 64, 1.2) +
        `<path d="M600 ${G + 22} h90 l-12 14 h-66z" fill="${bg}" stroke="${ink}" stroke-width="2"/><line x1="640" y1="${G + 22}" x2="640" y2="${G - 20}" stroke="${ink}" stroke-width="2.5"/><path d="M642 ${G - 16} L680 ${G + 16} H642Z" fill="${pale}" stroke="${ink}" stroke-width="1.5"/>`;
      break;
    case "guides": // signpost among trees, mountain behind
      fg = `<path d="M600 ${G - 40} L760 ${G - 190} L900 ${G - 70} L980 ${G - 120} L1120 ${G - 40}Z" fill="${land.mid}" stroke="${ink}" stroke-width="2.5"/><path d="M730 ${G - 162} L760 ${G - 190} L792 ${G - 160} L772 ${G - 150} L752 ${G - 164}Z" fill="${bg}"/>` +
        `<rect x="836" y="${G - 150}" width="8" height="150" fill="${ink}"/>` +
        `<path d="M844 ${G - 142} H930 L948 ${G - 128} L930 ${G - 114} H844Z" fill="${deep}" stroke="${ink}" stroke-width="2"/>` +
        `<path d="M836 ${G - 104} H756 L738 ${G - 90} L756 ${G - 76} H836Z" fill="${pale}" stroke="${ink}" stroke-width="2"/>` +
        `<path d="M844 ${G - 66} H912 L928 ${G - 54} L912 ${G - 42} H844Z" fill="${bg}" stroke="${ink}" stroke-width="2"/>` +
        tree(640, G + 2, 1.3) + tree(690, G + 2, .9) + tree(990, G + 2, 1.2) + tree(1040, G + 2, 1.5) + tree(1100, G + 2, 1);
      break;
    case "about": // agent's sign in front of a home
      fg = house(760, G, 170, pale) + tree(700, G + 2, 1.3) + tree(990, G + 2, 1.1) +
        `<rect x="600" y="${G - 120}" width="7" height="120" fill="${ink}"/><rect x="600" y="${G - 116}" width="80" height="6" fill="${ink}"/>` +
        `<rect x="612" y="${G - 106}" width="62" height="44" fill="${deep}" stroke="${ink}" stroke-width="2"/><rect x="622" y="${G - 96}" width="42" height="6" fill="${bg}"/><rect x="622" y="${G - 84}" width="30" height="5" fill="${bg}" opacity=".7"/>`;
      break;
    case "market": { // homes with a rising price line and bars above
      const pts = [[560, 150], [640, 132], [720, 140], [800, 110], [880, 118], [960, 86], [1040, 92], [1120, 60]];
      fg = [[600, 40], [660, 56], [720, 48], [780, 70], [840, 62], [900, 84], [960, 78], [1020, 96], [1080, 104]].map(([x, ht]) => `<rect x="${x}" y="${G - 70 - (ht as number)}" width="34" height="${ht}" fill="${pale}" stroke="${ink}" stroke-width="2"/>`).join("") +
        `<polyline points="${pts.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>` +
        pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${bg}" stroke="${ink}" stroke-width="3"/>`).join("") +
        house(560, G, 110, deep) + house(690, G, 90, mid) + `<rect x="800" y="${G - 120}" width="100" height="120" fill="${deep}" stroke="${ink}" stroke-width="2.5"/>` +
        Array.from({ length: 3 }, (_, r) => `<rect x="812" y="${G - 106 + r * 32}" width="76" height="10" fill="${ink}" opacity=".35"/>`).join("") +
        house(920, G, 120, pale) + tree(540, G + 2, 1) + tree(1060, G + 2, 1.2);
      break;
    }
    default: // area / neighbourhood
      /* house-fit-v1: group moved left so the last house ends inside the frame (the group is translated +150) */
      fg = house(470, G, 100, deep) + house(600, G, 130, pale) + `<rect x="760" y="${G - 140}" width="110" height="140" fill="${mid}" stroke="${ink}" stroke-width="2.5"/>` +
        Array.from({ length: 4 }, (_, r) => `<rect x="772" y="${G - 126 + r * 30}" width="86" height="10" fill="${ink}" opacity=".35"/>`).join("") + house(900, G, 110, pale) +
        tree(440, G + 2, 1.1) + tree(740, G + 2, .9) + tree(1032, G + 2, 1.1);
  } }
  // fernie-scene-v1: Fernie area pages swap the generic houses for the heritage downtown - fixed heritage colours, independent of the accent
  if (isFernie && (kind === "area" || /^downtown$/i.test(String(areaSlug)))) fg = fernieDowntownScene(G, ink, tree); // fernie-styles-v1: moved into its own function
  // fernie-area-scenes-v1: a scene of its own for each Fernie neighbourhood (downtown keeps the heritage block above)
  if (isFernie && kind === "condo" && !areaSlug) { const own = fernieAreaScene("condos", G, ink, tree); if (own) fg = own; }
  if (isFernie && areaSlug) { const own = fernieAreaScene(String(areaSlug).toLowerCase(), G, ink, tree); if (own) fg = own; if (own || /^downtown$/i.test(String(areaSlug))) kind = "area"; }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${sky}<!--lmb-->${far}${hills}${midTrees}${ground}<g class="subj"><!--lmf--><g transform="translate(${kind === "waterfront" ? "40 -38" : kind === "acreage" ? "20 0" : "150 0"})">${fg}</g></g></svg>`;
}

// fernie-styles-v1: downtown's heritage block (brick, stone, the courthouse-style gable), shared by every banner style
export function fernieDowntownScene(G: number, ink: string, tree: (x: number, y: number, s?: number, fill?: string) => string): string {
    const BRICK = "#a0645a", BRICK2 = "#9a5f55", BRICK_TOP = "#86524a", STONE = "#b59a7a", STONE_TOP = "#9c8364", SAND = "#c9b79c", SLATE = "#5e6b73", WIN = "#f1e6d6", DOOR = "#6e5b48";
    const st = `stroke="${ink}" stroke-width="2.5"`, sw = `stroke="${ink}" stroke-width="1.5"`;
    return `<rect x="534" y="${G - 132}" width="122" height="12" fill="${BRICK_TOP}" ${st}/><rect x="540" y="${G - 120}" width="110" height="120" fill="${BRICK}" ${st}/>` +
      [556, 586, 616].map((x) => `<rect x="${x}" y="${G - 104}" width="18" height="24" fill="${WIN}" ${sw}/>`).join("") +
      `<rect x="552" y="${G - 44}" width="58" height="32" fill="${WIN}" ${sw}/><rect x="620" y="${G - 46}" width="22" height="46" fill="${DOOR}"/>` +
      `<path d="M646 ${G - 96} V${G - 106} H672 V${G - 116} H718 V${G - 106} H744 V${G - 96}Z" fill="${STONE_TOP}" ${st}/><rect x="650" y="${G - 96}" width="90" height="96" fill="${STONE}" ${st}/>` +
      [664, 704].map((x) => `<rect x="${x}" y="${G - 80}" width="18" height="22" fill="${WIN}" ${sw}/>`).join("") +
      `<rect x="662" y="${G - 38}" width="66" height="28" fill="${WIN}" ${sw}/>` +
      `<rect x="760" y="${G - 130}" width="170" height="130" fill="${SAND}" ${st}/><path d="M748 ${G - 130} L845 ${G - 200} L942 ${G - 130}Z" fill="${SLATE}" ${st}/>` +
      `<rect x="900" y="${G - 172}" width="36" height="42" fill="${SAND}" ${st}/><path d="M892 ${G - 172} L918 ${G - 224} L944 ${G - 172}Z" fill="${SLATE}" ${st}/>` +
      [[782, G - 110], [826, G - 110], [870, G - 110], [782, G - 64], [870, G - 64]].map(([x, y]) => `<rect x="${x}" y="${y}" width="20" height="28" fill="${WIN}" ${sw}/>`).join("") +
      `<path d="M831 ${G} V${G - 34} Q845 ${G - 52} 859 ${G - 34} V${G}Z" fill="${DOOR}"/>` +
      `<rect x="934" y="${G - 110}" width="102" height="10" fill="${BRICK_TOP}" ${st}/><rect x="940" y="${G - 100}" width="90" height="100" fill="${BRICK2}" ${st}/>` +
      [956, 994].map((x) => `<rect x="${x}" y="${G - 84}" width="18" height="22" fill="${WIN}" ${sw}/>`).join("") +
      `<rect x="954" y="${G - 40}" width="62" height="30" fill="${WIN}" ${sw}/>` +
      tree(510, G + 2, 1.1) + tree(1060, G + 2, 1.2);
}

// fernie-area-scenes-v1: each Fernie neighbourhood gets its own foreground (fixed heritage colours, independent of the accent).
// Drawn in the same 1200x300 frame as heroArt's foreground: ground line at G, buildings between x 460 and 1060.
export function fernieAreaScene(slug: string, G: number, ink: string, tree: (x: number, y: number, s?: number, fill?: string) => string): string {
  const WIN = "#f1e6d6", DOOR = "#6e5b48", SLATE = "#5e6b73", SAND = "#c9b79c", BRICK = "#a0645a", STONE = "#b59a7a", SAGE = "#7d8f86",
    BLUEGREY = "#7f93a0", WOOD = "#9c7a56", CHAR = "#4f565c", RIVER = "#9fc1cf", CEDAR = "#55705f", LEAF = "#8a9a6a", GRASS = "#9aa58a";
  const st = `stroke="${ink}" stroke-width="2.5"`, sw = `stroke="${ink}" stroke-width="1.5"`;
  const win = (x: number, y: number, w = 18, h = 22) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${WIN}" ${sw}/>`;
  const door = (x: number, y: number, w = 20, h = 40) => `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${DOOR}"/>`;
  const gable = (x: number, w: number, h: number, roofH: number, wall: string, roof = SLATE, y = G) =>
    `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${wall}" ${st}/>` +
    `<path d="M${x - 8} ${y - h} L${x + w / 2} ${y - h - roofH} L${x + w + 8} ${y - h}Z" fill="${roof}" ${st}/>` +
    door(x + w * 0.42, y) + win(x + w * 0.12, y - h + 14) + win(x + w * 0.88 - 18, y - h + 14);
  const garage = (x: number, w: number, y = G) => `<rect x="${x}" y="${y - 30}" width="${w}" height="30" fill="${WIN}" ${sw}/>` +
    Array.from({ length: 3 }, (_, i) => `<line x1="${x}" y1="${y - 22 + i * 8}" x2="${x + w}" y2="${y - 22 + i * 8}" stroke="${ink}" stroke-width="1" opacity=".5"/>`).join("");
  const roundTree = (x: number, s = 1, fill = LEAF) => `<rect x="${x - 3}" y="${G - 34 * s}" width="6" height="${34 * s}" fill="${ink}"/>` +
    `<circle cx="${x}" cy="${G - 52 * s}" r="${26 * s}" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
  const cedar = (x: number, s = 1) => `<rect x="${x - 3}" y="${G - 14 * s}" width="6" height="${14 * s}" fill="${ink}"/>` +
    `<path d="M${x} ${G - 150 * s} L${x + 16 * s} ${G - 14 * s} H${x - 16 * s}Z" fill="${CEDAR}" stroke="${ink}" stroke-width="2"/>`;
  const aframe = (x: number, w: number, h: number, wall: string) =>
    `<path d="M${x} ${G} L${x + w / 2} ${G - h} L${x + w} ${G}Z" fill="${wall}" ${st}/>` +
    `<path d="M${x + w / 2 - 14} ${G - h + 22} L${x + w / 2} ${G - h} L${x + w / 2 + 14} ${G - h + 22}Z" fill="#fff" opacity=".9"/>` +
    `<path d="M${x + w * 0.3} ${G} V${G - h * 0.42} H${x + w * 0.7} V${G}Z" fill="${WIN}" ${sw}/>` +
    `<line x1="${x + w / 2}" y1="${G}" x2="${x + w / 2}" y2="${G - h * 0.42}" stroke="${ink}" stroke-width="1.5"/>`;
  switch (slug) {
    case "condos": { // fernie-condo-scene-v1: Buildings page - heritage brick block, timber-and-stone lodge condo, and a low walk-up with balconies
      const grid = (x0: number, y0: number, cols: number, rows: number, dx: number, dy: number, w = 16, h = 20) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => win(x0 + c * dx, y0 + r * dy, w, h)).join("")).join("");
      const rail = (x: number, y: number, w: number) => `<rect x="${x}" y="${y}" width="${w}" height="8" fill="${WOOD}" ${sw}/>`;
      const brick = `<rect x="464" y="${G - 182}" width="142" height="12" fill="#86524a" ${st}/><rect x="470" y="${G - 170}" width="130" height="170" fill="${BRICK}" ${st}/>` +
        grid(486, G - 156, 4, 4, 28, 34) + `<rect x="520" y="${G - 34}" width="30" height="34" fill="${DOOR}"/>`;
      const lodge = `<rect x="630" y="${G - 34}" width="190" height="34" fill="${STONE}" ${st}/><rect x="630" y="${G - 150}" width="190" height="116" fill="${WOOD}" ${st}/>` +
        `<path d="M618 ${G - 150} L725 ${G - 222} L832 ${G - 150}Z" fill="${SLATE}" ${st}/><path d="M700 ${G - 205} L725 ${G - 222} L750 ${G - 205}Z" fill="#fff" opacity=".9"/>` +
        `<path d="M700 ${G - 150} L725 ${G - 186} L750 ${G - 150}Z" fill="${WIN}" ${sw}/>` +
        grid(646, G - 138, 5, 3, 34, 36, 18, 22) + [G - 112, G - 76].map((y) => rail(640, y, 170)).join("") +
        `<rect x="712" y="${G - 34}" width="26" height="34" fill="${DOOR}"/>`;
      const walkup = `<rect x="844" y="${G - 122}" width="172" height="10" fill="${CHAR}" ${st}/><rect x="850" y="${G - 112}" width="160" height="112" fill="${BLUEGREY}" ${st}/>` +
        grid(864, G - 100, 4, 3, 38, 34, 22, 20) + [G - 76, G - 42].map((y) => rail(858, y, 144)).join("");
      return brick + lodge + walkup + tree(450, G + 2, 1.1) + tree(836, G + 2, 0.9) + tree(1036, G + 2, 1.2) + tree(1070, G + 2, 0.9);
    }
    case "fernie-alpine-resort": { // chalets at the base, a day lodge and a chairlift climbing the hill
      const lift = `<line x1="820" y1="${G - 20}" x2="1060" y2="${G - 210}" stroke="${ink}" stroke-width="2"/>` +
        [[860, G - 52], [940, G - 115], [1020, G - 178]].map(([x, y]) => `<line x1="${x}" y1="${G}" x2="${x}" y2="${y}" stroke="${ink}" stroke-width="3"/><line x1="${x - 8}" y1="${y}" x2="${x + 8}" y2="${y}" stroke="${ink}" stroke-width="3"/>`).join("") +
        [[880, G - 68], [910, G - 92], [970, G - 139], [1000, G - 163]].map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 14}" stroke="${ink}" stroke-width="1.5"/><rect x="${x - 7}" y="${y + 14}" width="14" height="6" fill="${BRICK}"/>`).join("");
      const lodge = `<rect x="640" y="${G - 70}" width="150" height="70" fill="${WOOD}" ${st}/><path d="M628 ${G - 70} L715 ${G - 150} L802 ${G - 70}Z" fill="${SLATE}" ${st}/>` +
        `<path d="M690 ${G - 128} L715 ${G - 150} L740 ${G - 128}Z" fill="#fff" opacity=".9"/>` + [656, 690, 724, 758].map((x) => win(x, G - 56, 18, 24)).join("") + `<rect x="700" y="${G - 108}" width="30" height="26" fill="${WIN}" ${sw}/>`;
      return lift + aframe(480, 90, 120, STONE) + aframe(560, 70, 96, BRICK) + lodge + aframe(800, 70, 90, SAGE) + tree(470, G + 2, 1) + tree(1080, G + 2, 1.2);
    }
    case "riverside": { // a row of modern riverside townhomes, with the river running across the front
      const colours = [CHAR, SAND, BLUEGREY, SAND, CHAR];
      const row = colours.map((c, i) => { const x = 520 + i * 84, h = 120 + (i % 2) * 12; return `<rect x="${x}" y="${G - h}" width="84" height="${h}" fill="${c}" ${st}/><rect x="${x - 4}" y="${G - h - 8}" width="92" height="8" fill="${ink}"/>` + win(x + 14, G - h + 16, 56, 26) + win(x + 14, G - h + 54, 24, 22) + garage(x + 12, 50); }).join("");
      const river = `<path d="M440 ${G - 2} C560 ${G - 14} 700 ${G + 8} 820 ${G - 4} S1020 ${G - 12} 1100 ${G - 2} V${G + 14} H440Z" fill="${RIVER}" stroke="${ink}" stroke-width="2"/>` +
        `<path d="M500 ${G + 4} h40 M640 ${G + 6} h30 M780 ${G + 3} h50 M940 ${G + 5} h36" stroke="#fff" stroke-width="2" opacity=".8"/>`;
      return tree(480, G - 4, 1.1) + row + tree(970, G - 4, 1.2) + tree(1030, G - 4, 0.9) + river;
    }
    case "west-fernie": { // modest bungalows and a picket fence, with a big cottonwood
      const fence = `<g stroke="${ink}" stroke-width="1.5">` + Array.from({ length: 30 }, (_, i) => `<path d="M${500 + i * 18} ${G} V${G - 18} L${503 + i * 18} ${G - 22} L${506 + i * 18} ${G - 18} V${G}" fill="${WIN}"/>`).join("") + `<line x1="500" y1="${G - 10}" x2="1040" y2="${G - 10}"/></g>`;
      return gable(520, 120, 60, 36, SAGE) + roundTree(690, 1.5) + gable(750, 110, 56, 32, SAND) + gable(900, 120, 62, 34, BRICK) + fence + tree(1060, G + 2, 1.1);
    }
    case "the-annex": { // narrow older two-storey homes close together, with porches and leafy street trees
      const homes = [[500, SAND], [600, BLUEGREY], [700, BRICK], [800, SAGE], [900, STONE]].map(([x, c]) => {
        const X = Number(x); return gable(X, 80, 110, 40, String(c)) + `<rect x="${X - 4}" y="${G - 44}" width="88" height="6" fill="${WOOD}" ${sw}/>` + `<line x1="${X}" y1="${G - 38}" x2="${X}" y2="${G}" stroke="${ink}" stroke-width="2"/><line x1="${X + 80}" y1="${G - 38}" x2="${X + 80}" y2="${G}" stroke="${ink}" stroke-width="2"/>`;
      }).join("");
      return homes + roundTree(590, 1.1) + roundTree(890, 1.25) + roundTree(1010, 1.4);
    }
    case "alpine-trails": { // a home tucked into the forest, with a trailhead sign and the trail climbing away
      const trail = `<path d="M600 ${G} C660 ${G - 20} 700 ${G - 10} 760 ${G - 30} S880 ${G - 40} 940 ${G - 70}" stroke="${WOOD}" stroke-width="5" fill="none" stroke-dasharray="10 8" stroke-linecap="round"/>`;
      const sign = `<rect x="566" y="${G - 70}" width="6" height="70" fill="${ink}"/><path d="M572 ${G - 68} H630 L642 ${G - 58} L630 ${G - 48} H572Z" fill="${WOOD}" ${st}/><path d="M584 ${G - 58} H622" stroke="${WIN}" stroke-width="3"/>`;
      const home = `<rect x="760" y="${G - 90}" width="140" height="90" fill="${CHAR}" ${st}/><path d="M748 ${G - 90} L840 ${G - 140} L912 ${G - 90}Z" fill="${WOOD}" ${st}/>` + win(774, G - 74, 40, 30) + win(846, G - 74, 40, 30) + door(818, G, 22, 40);
      return tree(480, G + 2, 1.4) + tree(520, G + 2, 1.1) + trail + sign + home + tree(700, G + 2, 1.3) + tree(940, G + 2, 1.5) + tree(990, G + 2, 1.2) + tree(1040, G + 2, 1.6);
    }
    case "montane": { // new mountain-modern homes with shed roofs, stepping up the slope
      const slope = `<path d="M460 ${G} C640 ${G - 10} 820 ${G - 50} 1080 ${G - 80} C1180 ${G - 92} 1290 ${G - 22} 1400 ${G} Z" fill="${ink}"/>`;
      const shed = (x: number, y: number, w: number, h: number, c: string) => `<path d="M${x} ${y} V${y - h} L${x + w} ${y - h - 24} V${y}Z" fill="${c}" ${st}/>` + win(x + 12, y - h + 8, w * 0.45, 30) + `<rect x="${x + w * 0.62}" y="${y - h - 4}" width="${w * 0.26}" height="${h + 4}" fill="${WOOD}" ${sw}/>`;
      return slope + shed(520, G - 4, 120, 80, CHAR) + shed(690, G - 22, 120, 84, SAND) + shed(860, G - 44, 120, 84, BLUEGREY) + tree(1010, G - 62, 1.1) + tree(1050, G - 70, 1.3) + tree(470, G + 2, 1);
    }
    case "ridgemont": { // hillside homes with garages, looking out across the valley
      const rise = `<path d="M460 ${G} C560 ${G - 30} 700 ${G - 44} 1080 ${G - 40} C1180 ${G - 38} 1260 ${G - 10} 1340 ${G} Z" fill="${ink}"/>`;
      const home = (x: number, y: number, c: string) => `<rect x="${x}" y="${y - 80}" width="130" height="80" fill="${c}" ${st}/><path d="M${x - 10} ${y - 80} L${x + 65} ${y - 124} L${x + 140} ${y - 80}Z" fill="${SLATE}" ${st}/>` +
        win(x + 14, y - 66, 34, 28) + win(x + 82, y - 66, 34, 28) + door(x + 56, y, 20, 38) + `<rect x="${x - 6}" y="${y - 34}" width="142" height="5" fill="${WOOD}"/>` +
        `<rect x="${x + 130}" y="${y - 50}" width="70" height="50" fill="${c}" ${st}/>` + garage(x + 138, 54, y);
      return rise + home(500, G - 30, SAGE) + home(740, G - 42, SAND) + tree(960, G - 40, 1.2) + tree(1010, G - 40, 1) + tree(475, G - 4, 1.1);
    }
    case "parkland-terraces": { // larger family homes with big garages on stepped, terraced lots
      const terrace = `<path d="M460 ${G} V${G - 16} H700 V${G - 34} H2200 V${G}Z" fill="${ink}"/>`;
      const big = (x: number, y: number, c: string) => `<rect x="${x}" y="${y - 90}" width="150" height="90" fill="${c}" ${st}/><path d="M${x - 10} ${y - 90} L${x + 75} ${y - 140} L${x + 160} ${y - 90}Z" fill="${SLATE}" ${st}/>` +
        win(x + 14, y - 76, 28, 26) + win(x + 108, y - 76, 28, 26) + door(x + 62, y, 22, 40) +
        `<rect x="${x + 150}" y="${y - 56}" width="100" height="56" fill="${c}" ${st}/><path d="M${x + 150} ${y - 56} L${x + 200} ${y - 76} L${x + 254} ${y - 56}Z" fill="${SLATE}" ${st}/>` + garage(x + 160, 36, y) + garage(x + 204, 36, y);
      return terrace + big(500, G - 16, SAND) + big(770, G - 34, BLUEGREY) + tree(1050, G - 34, 1.2) + tree(475, G - 16, 1);
    }
    case "the-cedars": { // a low mid-century modern home among tall cedars
      const home = `<rect x="640" y="${G - 70}" width="280" height="70" fill="${SAND}" ${st}/><rect x="626" y="${G - 80}" width="308" height="12" fill="${CHAR}" ${st}/>` +
        `<rect x="660" y="${G - 60}" width="130" height="44" fill="${WIN}" ${sw}/><line x1="703" y1="${G - 60}" x2="703" y2="${G - 16}" stroke="${ink}" stroke-width="1.5"/><line x1="746" y1="${G - 60}" x2="746" y2="${G - 16}" stroke="${ink}" stroke-width="1.5"/>` +
        `<rect x="806" y="${G - 70}" width="40" height="70" fill="${WOOD}" ${sw}/>` + door(818, G, 18, 44) + win(860, G - 56, 44, 30);
      return cedar(500, 1.1) + cedar(550, 1.4) + cedar(600, 1.2) + home + cedar(960, 1.5) + cedar(1010, 1.2) + cedar(1060, 1.35);
    }
    default:
      return ""; // downtown (and anything unknown) keeps the heritage downtown scene
  }
}

// banner-style-v1: every banner goes through here. No style saved = the classic look, exactly as before.
// "midcentury" = this file's scenes with the full brand palette; the other styles draw their own scenes (heroStyles.ts).
export function bannerArt(site: any, kind: string, seed: number, tone: { hue: number; sat: number; exact?: string }, place = "", slug = "") { // landmarks-v1
  const out = bannerArtBase(site, kind, seed, tone, place, slug);
  const lms = pickLandmarks(site?.landmarks, place, slug);
  return lms.length ? { ...out, svg: injectLandmarks(out.svg, String(site?.banner_style || "").toLowerCase(), kind, String(site?.accent_color || ""), lms) } : out;
}
function bannerArtBase(site: any, kind: string, seed: number, tone: { hue: number; sat: number; exact?: string }, place = "", slug = "") {
  const style = String(site?.banner_style || "").toLowerCase();
  const accent = String(site?.accent_color || "");
  if (isIslandPlace(place, slug)) return { ...islandBanner(style, kind, seed, accent, slug), ink: heroArtInk(kind, tone.hue, tone.sat, seed, tone.exact) }; // island-scenes-v1
  if (style && style !== "midcentury") {
    // fernie-styles-v1: Fernie keeps its skyline (ski hill + Three Sisters) and each neighbourhood keeps its own homes in every style
    const fernie = /^fernie$/i.test(String(place || "").trim()) && FERNIE_STYLES.has(style);
    const own = fernie ? fernieOwnScene(kind, slug) : null;
    const s = styledScene(style, kind, seed + ([...kind].reduce((t, c) => t * 31 + c.charCodeAt(0), 0) % 997), accent, fernie ? "" : place, !!own);
    if (s) return fernie ? { ...s, svg: fernieInStyle(s.svg, style, kind, accent, own) } : s;
  }
  if (style === "midcentury") { const P = palette(accent || "#2f6f73"); return { svg: heroArt(kind, seed, tone.hue, tone.sat, place, slug, tone.exact, P), bg: P.sky, ink: heroArtInk(kind, tone.hue, tone.sat, seed, tone.exact) }; }
  return { svg: heroArt(kind, seed, tone.hue, tone.sat, place, slug, tone.exact), bg: heroArtBg(kind, tone.hue, tone.sat), ink: heroArtInk(kind, tone.hue, tone.sat, seed, tone.exact) };
}

/* fernie-styles-v1: the newer banner styles (paper, linework, isometric, riso) draw Fernie the way Classic does -
   the ski hill with runs and a chairlift plus the Three Sisters behind the hills, and each neighbourhood's own homes
   (mountain-modern in Montane, chalets at the resort, heritage downtown ...) - recoloured to suit the style. */
const FERNIE_STYLES = new Set(["paper", "linework", "isometric", "riso"]);
type TreeFn = (x: number, y: number, s?: number, fill?: string) => string;
const fTree: TreeFn = (x, y, s = 1, fill = "#5f7a5c") => `<path d="M${x} ${(y - 64 * s).toFixed(1)} L${(x + 20 * s).toFixed(1)} ${y} H${(x - 20 * s).toFixed(1)}Z" fill="${fill}"/>`;
function fernieOwnScene(kind: string, slug = ""): ((G: number, ink: string, tree: TreeFn) => string) | null {
  const s = String(slug || "").toLowerCase();
  if (s === "downtown" || (kind === "area" && !s)) return fernieDowntownScene;
  if (kind === "condo" && !s) return (G, ink, tree) => fernieAreaScene("condos", G, ink, tree);
  if (s && fernieAreaScene(s, 250, "#000", fTree)) return (G, ink, tree) => fernieAreaScene(s, G, ink, tree);
  return null;
}
const fHex = (c: string) => { let m = String(c).trim(); if (/^#[0-9a-f]{3}$/i.test(m)) m = "#" + m.slice(1).split("").map((x) => x + x).join(""); const n = /^#[0-9a-f]{6}$/i.test(m) ? parseInt(m.slice(1), 16) : 0x777777; return [n >> 16, (n >> 8) & 255, n & 255]; };
const fMix = (a: string, b: string, t: number) => { const x = fHex(a), y = fHex(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const fLum = (c: string) => { const [r, g, b] = fHex(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const recolour = (svg: string, f: (c: string, attr: "fill" | "stroke") => string) => svg.replace(/\b(fill|stroke)="(#[0-9a-fA-F]{3,6})"/g, (_, a, c) => `${a}="${f(c, a)}"`);
// classic skyline paths (ground line 250), drawn in the colours each style hands in.
// outline: linework draws only the top edge of each range (no side or bottom lines); noFar drops the plain far range on the right.
const SKY_HILL = "M-2300 190 L-2050 150 L-1900 165 L-1700 95 L-1580 120 L-1420 72 L-1250 110 L-1050 140 L-800 160 L-600 188";
const SKY_FAR = "M40 186 L180 150 L320 165 L480 128 L700 160 L900 150 L1200 175";
const SKY_SIS = "M-820 250 L-560 192 L-460 150 L-400 160 L-330 75 L-310 100 L-285 60 L-262 100 L-238 80 L-200 140 L-120 158 L0 175 L80 192 L320 250";
const fernieSkyline = (mtn: string, sis: string, far: string, snow: string, lift: string, extra = "", outline = "", noFar = false) => {
  const land = (d: string, x0: number, fill: string) => `<path d="${d} V300 H${x0}Z" fill="${fill}"${extra}/>` + (outline ? `<path d="${d}" fill="none" stroke="${outline}" stroke-width="1" stroke-linejoin="round"/>` : "");
  return land(SKY_HILL, -2300, mtn) +
    `<path d="M-1730 110 L-1700 95 L-1668 112 L-1690 106 L-1712 116Z M-1455 92 L-1420 72 L-1385 95 L-1405 89 L-1425 99Z" fill="${snow}"/>` +
    `<g stroke="${snow}" stroke-width="6" fill="none" opacity=".75" stroke-linecap="round"><path d="M-1430 84 Q-1470 140 -1500 196"/><path d="M-1410 84 Q-1390 140 -1400 198"/><path d="M-1365 96 Q-1325 150 -1312 192"/><path d="M-1705 106 Q-1730 150 -1748 194"/></g>` +
    `<line x1="-1620" y1="205" x2="-1440" y2="90" stroke="${lift}" stroke-width="2"/>` +
    [[-1584, 182], [-1548, 159], [-1512, 136], [-1476, 113]].map(([x, y]) => `<circle cx="${x}" cy="${y + 6}" r="4" fill="${lift}"/>`).join("") +
    (noFar ? "" : land(SKY_FAR, 40, far)) +
    land(SKY_SIS, -820, sis) +
    `<path d="M-345 95 L-330 75 L-316 92 L-328 88Z M-298 82 L-285 60 L-272 84 L-285 78Z M-250 96 L-238 80 L-226 98 L-238 93Z" fill="${snow}"/>`;
};
function fernieInStyle(svg: string, style: string, kind: string, accent: string, own: ((G: number, ink: string, tree: TreeFn) => string) | null): string {
  const P = palette(accent || "#2f6f73");
  const water = kind === "waterfront";
  const Gs = style === "linework" ? 236 : style === "isometric" ? 214 : water ? (style === "paper" ? 232 : 240) : 252;
  const dy = Gs - 250;
  const fid = "fs" + Math.round(P.h) + style.slice(0, 2);
  let back = "", front = "", defs = "";
  const fg = own ? own(250, "#3c4642", fTree) : "";
  if (style === "linework") {
    const pen = P.pen, PAPER = "#f6f1e6";
    back = fernieSkyline(fMix(P.washA, PAPER, 0.25), fMix(P.washA, PAPER, 0.05), fMix(P.washA, PAPER, 0.5), PAPER, pen, "", pen, true);
    // ink outlines on a pale wash: every shape gets the pen line, colours fade toward the paper
    if (fg) front = recolour(fg, (c, a) => (a === "stroke" ? pen : fMix(c, PAPER, fLum(c) > 0.8 ? 0.2 : 0.55))).replace(/<(rect|path|circle|ellipse|polygon)((?:(?!stroke=)[^>])*?)(\/?)>/g, (m, t, attrs, close) => (/fill="none"/.test(attrs) ? m : `<${t}${attrs} stroke="${pen}" stroke-width="1.1" stroke-linejoin="round"${close}>`)).replace(/stroke-width="(2\.5|2|3)"/g, 'stroke-width="1.3"').replace(/stroke-width="1\.5"/g, 'stroke-width=".8"');
  } else if (style === "paper") {
    defs = `<defs><filter id="${fid}" x="-3100" y="-60" width="4700" height="420" filterUnits="userSpaceOnUse"><feDropShadow dx="0" dy="-1.6" stdDeviation=".7" flood-color="#2b2118" flood-opacity=".34"/></filter></defs>`;
    const sh = ` filter="url(#${fid})"`;
    back = defs + fernieSkyline(fMix(P.ridges[0], P.sky, 0.25), P.ridges[0], fMix(P.ridges[0], P.sky, 0.5), "#fbf8f2", fMix(P.ridges[3], P.sky, 0.3), sh);
    // cut paper: no ink outlines, colours nudged toward the brand palette, each piece casting a soft shadow
    if (fg) front = `<g${sh}>` + recolour(fg, (c, a) => (a === "stroke" ? fMix(c, P.ridges[4], 0.3) : fMix(c, P.wallB, 0.18))).replace(/stroke-width="(2\.5|2|3)"/g, 'stroke-width="0"').replace(/stroke-width="1\.5"/g, 'stroke-width=".6"') + `</g>`;
  } else if (style === "isometric") {
    back = fernieSkyline(fMix(P.ridges[1], P.sky, 0.35), fMix(P.ridges[1], P.sky, 0.1), fMix(P.ridges[0], P.sky, 0.4), "#fbf8f2", fMix(P.ridges[3], P.sky, 0.2));
    // a block model: each building gets a darker side face pushed back and to the right
    if (fg) { const flat = recolour(fg, (c, a) => (a === "stroke" ? fMix(c, "#1b1712", 0.2) : fMix(c, P.wallB, 0.12))).replace(/stroke-width="(2\.5|2|3)"/g, 'stroke-width="1"').replace(/stroke-width="1\.5"/g, 'stroke-width=".6"'); const side = recolour(fg, (c) => fMix(c, "#1b1712", 0.38)).replace(/stroke-width="[\d.]+"/g, 'stroke-width="0"'); front = `<g transform="translate(7 -4)">${side}</g>${flat}`; }
  } else if (style === "riso") {
    const { A1, B1 } = risoInks(accent);
    const rid = (svg.match(/id="(rs[^"]*?)a1"/) || [])[1] || "";
    back = `<g opacity=".55">` + fernieSkyline(rid ? `url(#${rid}a1)` : A1, A1, A1, "#f4efe3", A1, "", "", true) + `</g>`;
    // two inks: dark pieces in ink A, mid tones in ink B (solid or halftone), light pieces left as paper
    // riso-front-v1: each dotted piece gets bare paper under it, so nothing behind shows through the homes
    if (fg) front = recolour(fg, (c, a) => { if (a === "stroke") return A1; const l = fLum(c); return l < 0.42 ? A1 : l < 0.62 ? B1 : l < 0.82 ? (rid ? `url(#${rid}b2)` : B1) : "#f4efe3"; }).replace(/stroke-width="(2\.5|2|3)"/g, 'stroke-width="1.6"').replace(/stroke-width="1\.5"/g, 'stroke-width="1"').replace(/<(\w+)([^>]*?)fill="(url\(#[^)"]*\))"([^>]*?)\/>/g, '<$1$2fill="#f4efe3"$4/><$1$2fill="$3"$4/>');
  }
  const out = svg.replace("<!--lmb-->", `<!--lmb--><g class="fernie-sky" transform="translate(0 ${dy})">${back}</g>`);
  return front ? out.replace("<!--lmf-->", `<!--lmf--><g class="fernie-own" transform="translate(150 ${dy})">${front}</g>`) : out;
}
