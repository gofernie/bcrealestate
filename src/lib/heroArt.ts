// hero-art-v1: wide flat illustration for type/area page banners, in the Local News card style (soft monotone sky, sun, hills, ink-outlined buildings).
// Pure string SVG. Kind picks the scene; the hue drifts per kind so pages feel related but distinct.
const hsl = (h: number, s: number, l: number) => {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
};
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

export const heroArtBg = (kind: string, hue?: number, sat = 1) => hsl(hue ?? HUE[kind] ?? 175, Math.min(60, 16 * sat), 94);
// ground-tone-v1: each page's ground (and its stats band) gets its own depth of the brand colour, from deep to mid-dark
const inkTone = (kind: string, seed = 0) => { const k = ((seed * 2246822519) ^ [...kind].reduce((t, c) => t * 37 + c.charCodeAt(0), 11)) >>> 0; return { l: 46 + (k % 13), s: 0.55 + ((k >>> 5) % 7) / 20 }; }; // ground-soft-v1: lighter, calmer ground (was l 17-35)
export const heroArtInk = (kind: string, hue?: number, sat = 1, seed = 0) => { const t = inkTone(kind, seed); return hsl(hue ?? HUE[kind] ?? 175, Math.min(60, 26 * sat * t.s), t.l); };

// brand-tint-v1: banners take their colour from the agent's brand colour (muted), shifted a few degrees per page for variety.
// No brand colour, or a near-grey one (black/white logos): warm greys.
export function brandTone(accent: string | null | undefined, vary = 0) {
  const m = String(accent || "").trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return { hue: 36, sat: 0.3 };
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.15 || d < 0.06) return { hue: 36, sat: 0.3 };
  let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  // brand-tint-v2: hue taken exactly from the agent's colour (no shift); sat carries how colourful the brand is (1 = our base muted level)
  void vary;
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

export function heroArt(kind: string, seed = 0, hue?: number, sat = 1) {
  const h = hue ?? HUE[kind] ?? 175;
  // tones-v1: one hue, a spread of tones; each page shuffles which tone the main shapes get and nudges lightness, so pages differ
  let ts = (seed * 40503 + [...kind].reduce((t, c) => t * 33 + c.charCodeAt(0), 5)) >>> 0;
  const tr = () => { ts = (ts * 1103515245 + 12345) >>> 0; return (ts >>> 8) / 16777216; };
  const S = (v: number) => Math.min(60, v * sat);
  const bg = hsl(h, S(16), 94), ink = heroArtInk(kind, h, sat, seed), hillTone = hsl(h, S(14), 87);
  const toneSet = [hsl(h, S(14), 86 - Math.round(tr() * 4)), hsl(h, S(20), 72 + Math.round(tr() * 6)), hsl(h, S(26), 56 + Math.round(tr() * 8)), hsl(h, S(30), 42 + Math.round(tr() * 8))];
  for (let i = toneSet.length - 1; i > 0; i--) { const j = Math.floor(tr() * (i + 1)); [toneSet[i], toneSet[j]] = [toneSet[j], toneSet[i]]; }
  const [pale, mid, deep] = toneSet;
  const W = 1200, H = 300, G = 250; // ground line
  const sunX = 980 + (seed % 5) * 30;
  const house = (x: number, y: number, w: number, fill: string) =>
    `<path d="M${x} ${y} V${y - w * .55} L${x + w / 2} ${y - w * .95} L${x + w} ${y - w * .55} V${y}Z" fill="${fill}" stroke="${ink}" stroke-width="2.5"/>` +
    `<rect x="${x + w * .4}" y="${y - w * .36}" width="${w * .2}" height="${w * .36}" fill="${ink}"/>` +
    `<rect x="${x + w * .12}" y="${y - w * .46}" width="${w * .16}" height="${w * .13}" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>` +
    `<rect x="${x + w * .72}" y="${y - w * .46}" width="${w * .16}" height="${w * .13}" fill="${bg}" stroke="${ink}" stroke-width="1.5"/>`;
  const tree = (x: number, y: number, s = 1, fill = mid) =>
    `<rect x="${x - 2.5}" y="${y - 12 * s}" width="5" height="${12 * s}" fill="${ink}"/><path d="M${x} ${y - 58 * s} L${x + 18 * s} ${y - 12 * s} H${x - 18 * s}Z" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
  const sky = `<rect width="${W}" height="${H}" fill="${bg}"/><circle cx="${sunX}" cy="78" r="38" fill="${hillTone}"/>`;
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
  const farTone = hsl(h, S(10), 90), farTree = hsl(h, S(12), 81), midTree = hsl(h, S(16), 72);
  const tri = (x: number, y: number, sc: number, fill: string) => `<path d="M${x} ${Math.round(y - 58 * sc)} L${Math.round(x + 18 * sc)} ${y} H${Math.round(x - 18 * sc)}Z" fill="${fill}"/>`;
  const clouds = Array.from({ length: 7 }, () => { const x = Math.round(-3200 + tr() * 3800), y = Math.round(34 + tr() * 60), w = 40 + Math.round(tr() * 40); return `<g fill="#fff" opacity=".75"><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${Math.round(w * .32)}"/><ellipse cx="${x - Math.round(w * .45)}" cy="${y + 4}" rx="${Math.round(w * .5)}" ry="${Math.round(w * .24)}"/><ellipse cx="${x + Math.round(w * .2)}" cy="${y - Math.round(w * .18)}" rx="${Math.round(w * .45)}" ry="${Math.round(w * .3)}"/></g>`; }).join("");
  const groves = Array.from({ length: 10 }, () => { const cx = Math.round(-3400 + tr() * 4000), n = 3 + Math.floor(tr() * 4); return Array.from({ length: n }, (_, i) => tri(cx + i * Math.round(9 + tr() * 7), G - 44 - Math.round(tr() * 8), 0.3 + tr() * 0.22, farTree)).join(""); }).join("");
  const farHouses = Array.from({ length: 2 }, () => { const x = Math.round(-1300 + tr() * 1700), y = G - 46, w = 18 + Math.round(tr() * 8); return `<path d="M${x} ${y} V${y - w * .55} L${x + w / 2} ${y - w * .95} L${x + w} ${y - w * .55} V${y}Z" fill="${farTree}"/>`; }).join("");
  const flock = (cx: number, cy: number, n: number) => Array.from({ length: n }, (_, i) => { const x = cx + i * 18 + Math.round(tr() * 10), y = cy + Math.round((i % 2 ? 1 : -1) * tr() * 9) + i * 2, w = 5 + Math.round(tr() * 4); return `<path d="M${x - w} ${y - 3} Q${x - w / 2} ${y - 7} ${x} ${y} Q${x + w / 2} ${y - 7} ${x + w} ${y - 3}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" opacity=".4"/>`; }).join("");
  const birds = flock(Math.round(-1100 + tr() * 500), Math.round(50 + tr() * 30), 4 + Math.floor(tr() * 2)) + flock(Math.round(-350 + tr() * 500), Math.round(70 + tr() * 30), 3);
  const far = `<g class="far">${clouds}<path d="${roll(G - 62, 26, 6)} V${H} H-9000Z" fill="${farTone}"/>${groves}${farHouses}${birds}</g>`;
  const midTrees = `<g class="far">${Array.from({ length: 15 }, () => tri(Math.round(-3300 + tr() * 3900), G - 22 - Math.round(tr() * 10), 0.42 + tr() * 0.3, midTree)).join("")}</g>`;
  const ground = `<path d="${roll(G, 14, 3)} V${H} H-9000Z" fill="${ink}"/>`;
  let fg = "";
  switch (kind) {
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
        [[640, G - 46], [1000, G - 46], [560, G], [1080, G]].map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x}" y2="${(y as number) - 34}" stroke="${ink}" stroke-width="3"/><path d="M${x} ${(y as number) - 34} h16 l-6 6 l6 6 h-16z" fill="${deep}"/>`).join("") +
        `<path d="M640 ${G - 46} L1000 ${G - 46}" stroke="${ink}" stroke-width="2" stroke-dasharray="8 8"/>` +
        `<rect x="790" y="${G - 88}" width="64" height="40" fill="${bg}" stroke="${ink}" stroke-width="2"/><rect x="818" y="${G - 48}" width="6" height="40" fill="${ink}"/><text x="822" y="${G - 62}" font-family="Georgia,serif" font-size="16" font-weight="700" fill="${ink}" text-anchor="middle">SOLD?</text>`.replace("SOLD?", "LOT") +
        tree(520, G + 2, 1.3) + tree(1110, G + 2, 1.1) + tree(1160, G + 2, 1.4);
      break;
    case "acreage":
      fg = `<path d="M480 ${G - 10} C640 ${G - 40} 820 ${G - 30} 1200 ${G - 50} V${G} H480Z" fill="${mid}"/>` +
        Array.from({ length: 7 }, (_, i) => `<path d="M${520 + i * 90} ${G - 6} q40 -16 80 -26" stroke="${deep}" stroke-width="3" fill="none" opacity=".6"/>`).join("") +
        `<rect x="880" y="${G - 120}" width="120" height="90" fill="${deep}" stroke="${ink}" stroke-width="2.5"/><path d="M866 ${G - 120} L940 ${G - 172} L1014 ${G - 120}Z" fill="${ink}"/><path d="M920 ${G - 30} V${G - 78} H960 V${G - 30}" fill="${bg}" stroke="${ink}" stroke-width="2"/><path d="M920 ${G - 78} L960 ${G - 30} M960 ${G - 78} L920 ${G - 30}" stroke="${ink}" stroke-width="2"/>` +
        `<rect x="1030" y="${G - 150}" width="30" height="120" rx="14" fill="${pale}" stroke="${ink}" stroke-width="2.5"/>` + tree(560, G - 8, 1.2) + tree(620, G - 12, .9) + tree(1150, G - 30, 1.3);
      break;
    case "waterfront":
      fg = `<rect x="-9000" y="${G - 20}" width="${W + 9000}" height="${H - G + 20}" fill="${mid}"/>` +
        [0, 1, 2].map((r) => `<path d="M-8800 ${G + r * 16} q30 -8 60 0${" t60 0".repeat(166)}" stroke="${bg}" stroke-width="2" fill="none" opacity=".55"/>`).join("") +
        `<path d="M520 ${G - 20} C620 ${G - 70} 820 ${G - 80} 1200 ${G - 70} V${G - 20}Z" fill="${ink}"/>` + house(700, G - 56, 110, deep) + house(860, G - 64, 130, pale) + tree(660, G - 50, 1) + tree(1040, G - 64, 1.2) +
        `<path d="M600 ${G + 22} h90 l-12 14 h-66z" fill="${bg}" stroke="${ink}" stroke-width="2"/><line x1="640" y1="${G + 22}" x2="640" y2="${G - 20}" stroke="${ink}" stroke-width="2.5"/><path d="M642 ${G - 16} L680 ${G + 16} H642Z" fill="${pale}" stroke="${ink}" stroke-width="1.5"/>`;
      break;
    case "guides": // signpost among trees, mountain behind
      fg = `<path d="M600 ${G - 40} L760 ${G - 190} L900 ${G - 70} L980 ${G - 120} L1120 ${G - 40}Z" fill="${mid}" stroke="${ink}" stroke-width="2.5"/><path d="M730 ${G - 162} L760 ${G - 190} L792 ${G - 160} L772 ${G - 150} L752 ${G - 164}Z" fill="${bg}"/>` +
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
      fg = house(540, G, 100, deep) + house(670, G, 130, pale) + `<rect x="830" y="${G - 140}" width="110" height="140" fill="${mid}" stroke="${ink}" stroke-width="2.5"/>` +
        Array.from({ length: 4 }, (_, r) => `<rect x="842" y="${G - 126 + r * 30}" width="86" height="10" fill="${ink}" opacity=".35"/>`).join("") + house(970, G, 110, pale) +
        tree(510, G + 2, 1.1) + tree(810, G + 2, .9) + tree(1110, G + 2, 1.3) + tree(1160, G + 2, 1);
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${sky}${far}${hills}${midTrees}${ground}<g transform="translate(${kind === "waterfront" ? "40 -38" : kind === "acreage" ? "20 0" : "150 0"})">${fg}</g></svg>`;
}
