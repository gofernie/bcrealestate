// hero-styles-v1: banner styles that draw their own scene (layered paper, architectural linework, isometric, risograph),
// plus the brand palette every style (mid-century included) takes its colours from. Pure string SVG, 1200x300 frame,
// drawn far to the left as well because wide screens show the banner past the left edge of its 4:1 box.
// lineScene: an architectural line drawing (wide horizon, fine ink lines, light wash, buildings in elevation).
// Both are 1200x300 strings, seeded per page, tinted from the site's brand ink.
const hx = (c: string) => { const m = String(c).match(/^#?([0-9a-f]{6})$/i); const n = m ? parseInt(m[1], 16) : 0x2f6f73; return [n >> 16, (n >> 8) & 255, n & 255]; };
const th = (r: number[]) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a: string, b: string, t: number) => { const x = hx(a), y = hx(b); return th(x.map((v, i) => v + (y[i] - v) * t)); };
const rng = (seed: number) => { let s = (seed * 2654435761 + 12345) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const W = 1200, H = 300;
const PAPER = "#f6f1e6";
// palette-v1: a full complementary palette from one brand colour: ridges and land lean analogous, buildings and sun
// take the complement and split-complements, trees and water pull toward green and blue so scenes stay natural.
const hsl2 = (h: number, s: number, l: number) => { h = ((h % 360) + 360) % 360; const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return th([f(0), f(8), f(4)].map((x) => x * 255)); };
const toHsl = (c: string) => { const [R, G2, B] = hx(c).map((v) => v / 255); const mx = Math.max(R, G2, B), mn = Math.min(R, G2, B), d = mx - mn, l = (mx + mn) / 2; const s2 = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); let h = d === 0 ? 0 : mx === R ? ((G2 - B) / d) % 6 : mx === G2 ? (B - R) / d + 2 : (R - G2) / d + 4; return [(h * 60 + 360) % 360, s2, l]; };
const hueLerp = (a: number, b: number, t: number) => { const d = ((b - a + 540) % 360) - 180; return a + d * t; };

// sun-mix-v1: each page puts its sun somewhere different (left, middle or right of the sky) at its own size
export const sunAt = (seed: number) => { let q = (Math.abs(Math.round(seed)) * 2246822519 + 3266489917) >>> 0; const r = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; }; const z = r(); return { x: Math.round(z < 0.35 ? 110 + r() * 320 : z < 0.6 ? 470 + r() * 240 : 870 + r() * 250), y: Math.round(44 + r() * 62), r: Math.round(18 + r() * 30) }; };
export type Palette = { h: number; sky: string; sun: string; ridges: string[]; water: string[]; tree: string; tree2: string; wallA: string; wallB: string; wallC: string; roofA: string; roofB: string; pen: string; washA: string; washB: string; cut: string };
export function palette(accent: string): Palette {
  const [h0, s0] = toHsl(accent); const grey = s0 < 0.12; const h = grey ? 30 : h0; const S = grey ? 0.12 : Math.max(0.3, Math.min(0.62, s0));
  const comp = h + 180, an = h - 28;
  // houses take the complement, but never green: greens become ochre or slate blue so buildings read as buildings
  const earth = (hh: number) => { const c = ((hh % 360) + 360) % 360; return c > 60 && c < 120 ? 38 : c >= 120 && c < 180 ? 205 : c > 280 && c < 345 ? 356 : c; };
  return {
    h,
    sky: hsl2(hueLerp(h, 45, 0.65), 0.3 * S + 0.1, 0.94),
    sun: hsl2(hueLerp(38, h, 0.12), 0.72, 0.74),
    ridges: [hsl2(an, S * 0.45, 0.84), hsl2(hueLerp(an, h, 0.4), S * 0.55, 0.72), hsl2(h, S * 0.65, 0.6), hsl2(hueLerp(h, h + 18, 0.6), S * 0.75, 0.46), hsl2(h, S * 0.85, 0.32)],
    water: [hsl2(hueLerp(205, h, 0.15), 0.36, 0.72), hsl2(hueLerp(205, h, 0.15), 0.4, 0.58), hsl2(hueLerp(210, h, 0.15), 0.44, 0.45)],
    tree: hsl2(hueLerp(140, h, 0.18), 0.34, 0.3), tree2: hsl2(hueLerp(125, h, 0.18), 0.28, 0.45),
    wallA: hsl2(earth(comp), 0.38, 0.5), wallB: hsl2(hueLerp(comp, 42, 0.6), 0.32, 0.85), wallC: hsl2(earth(comp - 35), 0.28, 0.62),
    roofA: hsl2(earth(comp), 0.34, 0.3), roofB: hsl2(h, S * 0.8, 0.3),
    pen: hsl2(h, 0.3, 0.2), washA: hsl2(an, S * 0.4, 0.88), washB: hsl2(h, S * 0.45, 0.8), cut: hsl2(hueLerp(h, 45, 0.6), 0.3, 0.95),
  };
}


export function lineScene(kind: string, seed: number, accent: string, place = "", bare = false): string { // fernie-styles-v1: bare = no houses (the page draws its own)
  const P = palette(accent); const ink = P.ridges[4];
  const r = rng(seed + 3);
  const pen = P.pen, washA = P.washA, washB = P.washB, seaL = mix(P.water[0], PAPER, 0.35);
  const brick = P.wallA, cream = P.wallB, wood = P.wallC;
  const L = (d: string, w = 1.1, extra = "") => `<path d="${d}" fill="none" stroke="${pen}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const G = 236; // horizon / ground line
  const isMountain = /^fernie$|whistler|revelstoke|golden|rossland|nelson|kimberley|sparwood|sun-peaks/i.test(place) || kind === "guides";
  const isWater = kind === "waterfront";
  // far ridges: long low lines with a pale wash underneath
  const ridge = (base: number, amp: number, steps: number, sharp: boolean) => {
    const xs: number[] = []; for (let x = -3000; x <= W + 200; x += W / steps) xs.push(x + (r() - 0.5) * 40);
    const ys = xs.map((_, i) => base - (sharp ? (i % 2 ? amp * (0.6 + r() * 0.5) : amp * 0.15 * r()) : amp * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.3 + seed)))));
    let d = `M${xs[0].toFixed(0)} ${ys[0].toFixed(0)}`; for (let i = 1; i < xs.length; i++) d += sharp ? ` L${xs[i].toFixed(0)} ${ys[i].toFixed(0)}` : ` C${(xs[i - 1] + (xs[i] - xs[i - 1]) / 2).toFixed(0)} ${ys[i - 1].toFixed(0)} ${(xs[i] - (xs[i] - xs[i - 1]) / 2).toFixed(0)} ${ys[i].toFixed(0)} ${xs[i].toFixed(0)} ${ys[i].toFixed(0)}`;
    return d;
  };
  const far = ridge(G - 12, isMountain ? 120 : 40, isMountain ? 9 : 5, isMountain), near = ridge(G - 2, isMountain ? 55 : 22, isMountain ? 13 : 7, false);
  let art = `<path d="${far} V${G + 2} H-3000Z" fill="${washA}"/>` + L(far, 1) + `<path d="${near} V${G + 2} H-3000Z" fill="${washB}"/>` + L(near, 1.1);
  if (isMountain) { // snow lines on peaks
    const m = far.match(/L(-?\d+) (\d+)/g) || []; m.forEach((s, i) => { const [x, y] = s.slice(1).split(" ").map(Number); if (y < G - 70 && i % 2 === 0) art += L(`M${x - 14} ${y + 18} L${x - 4} ${y + 10} L${x + 3} ${y + 16} L${x + 12} ${y + 12}`, 0.8); });
  }
  // ground / water plane
  if (isWater) art += `<rect x="-3000" y="${G}" width="4700" height="${H - G}" fill="${seaL}"/>` + Array.from({ length: 16 }, (_, k) => { const y = G + 8 + (k % 9) * 7, x = -2000 + r() * 2900; return L(`M${x.toFixed(0)} ${y} h${(60 + r() * 160).toFixed(0)}`, 0.7, ` opacity=".6"`); }).join("") + L(`M-3000 ${G} H${W + 200}`, 1.2);
  else art += `<rect x="-3000" y="${G}" width="4700" height="${H - G}" fill="${washB}"/>` + L(`M-3000 ${G} H${W + 200}`, 1.2) + Array.from({ length: 12 }, (_, k) => L(`M${(-2000 + r() * 3100).toFixed(0)} ${G + 10 + (k % 6) * 9} h${(30 + r() * 90).toFixed(0)}`, 0.6, ` opacity=".45"`)).join("");
  // drawn pines (outline + a few branch strokes)
  const pine = (x: number, y: number, s: number) => { let d = `M${x} ${y - 70 * s}`; for (let k = 0; k < 4; k++) { const yy = y - 70 * s + (k + 1) * 15 * s, w = (6 + k * 5) * s; d += ` L${x + w} ${yy} L${x + w * 0.45} ${yy}`; } d += ` L${x + 24 * s} ${y - 6 * s} H${x - 24 * s}`; for (let k = 3; k >= 0; k--) { const yy = y - 70 * s + (k + 1) * 15 * s, w = (6 + k * 5) * s; d += ` L${x - w * 0.45} ${yy} L${x - w} ${yy}`; } d += "Z"; return `<path d="${d}" fill="${P.tree2}" fill-opacity=".6" stroke="${pen}" stroke-width="1"/>` + L(`M${x} ${y - 6 * s} V${y}`, 1.2); };
  // buildings in elevation: gable house with siding lines and mullioned windows
  const house = (x: number, y: number, w: number, h: number, fill: string) => {
    const roof = y - h - w * 0.38;
    let s = `<path d="M${x} ${y} V${y - h} L${x + w / 2} ${roof} L${x + w} ${y - h} V${y}Z" fill="${fill}" stroke="${pen}" stroke-width="1.3" stroke-linejoin="round"/>` + L(`M${x - 6} ${y - h + 4} L${x + w / 2} ${roof - 3} L${x + w + 6} ${y - h + 4}`, 1.3);
    for (let k = 1; k < 6; k++) s += L(`M${x + 2} ${y - (h * k) / 6} H${x + w - 2}`, 0.4, ` opacity=".5"`);
    const win = (wx: number, wy: number, ww: number, wh: number) => `<rect x="${wx}" y="${wy}" width="${ww}" height="${wh}" fill="${PAPER}" stroke="${pen}" stroke-width="1"/>` + L(`M${wx + ww / 2} ${wy} V${wy + wh} M${wx} ${wy + wh / 2} H${wx + ww}`, 0.7);
    s += win(x + w * 0.14, y - h * 0.72, w * 0.22, h * 0.3) + win(x + w * 0.64, y - h * 0.72, w * 0.22, h * 0.3) + `<rect x="${x + w * 0.42}" y="${y - h * 0.5}" width="${w * 0.16}" height="${h * 0.5}" fill="${mix(pen, PAPER, 0.4)}" stroke="${pen}" stroke-width="1"/>`;
    return s;
  };
  const tower = (x: number, y: number, w: number, h: number, fill: string) => {
    let s = `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${fill}" stroke="${pen}" stroke-width="1.3"/>` + L(`M${x - 4} ${y - h} H${x + w + 4}`, 1.6);
    const cols = Math.max(2, Math.floor(w / 18)), rows = Math.floor((h - 16) / 20);
    for (let rr = 0; rr < rows; rr++) for (let c = 0; c < cols; c++) s += `<rect x="${(x + 6 + c * ((w - 12) / cols)).toFixed(1)}" y="${y - h + 10 + rr * 20}" width="${((w - 12) / cols - 5).toFixed(1)}" height="12" fill="${PAPER}" stroke="${pen}" stroke-width=".7"/>`;
    return s;
  };
  let fg = "";
  const X = 760 + Math.floor(r() * 60);
  if (kind === "condo") fg = tower(X - 60, G, 90, 150, cream) + tower(X + 40, G, 70, 190, mix(brick, PAPER, 0.25)) + tower(X + 120, G, 100, 120, cream) + pine(X - 90, G, 0.9) + pine(X + 250, G, 1.1);
  else if (kind === "lot") { // lot-scene-v1: surveyed lot outline, stakes with flags, a sign
    const stake = (x: number, y: number) => L(`M${x} ${y} V${y - 60}`, 1.8) + `<path d="M${x} ${y - 60} h26 l-8 9 l8 9 h-26z" fill="${mix(brick, PAPER, 0.15)}" stroke="${pen}" stroke-width="1"/>`; // big-pegs-v1
    fg = `<path d="M${X - 140} ${G + 6} L${X - 80} ${G - 26} H${X + 240} L${X + 300} ${G + 6}Z" fill="${mix(washB, cream, 0.5)}" stroke="${pen}" stroke-width="1.1" stroke-dasharray="6 5"/>` +
      L(`M${X - 80} ${G - 26} L${X + 300} ${G + 6} M${X + 240} ${G - 26} L${X - 140} ${G + 6}`, 0.5, ` opacity=".35" stroke-dasharray="3 6"`) +
      stake(X - 80, G - 26) + stake(X + 240, G - 26) + stake(X - 140, G + 6) + stake(X + 300, G + 6) +
      L(`M${X + 80} ${G - 6} V${G - 70}`, 1.4) + `<rect x="${X + 48}" y="${G - 92}" width="66" height="36" fill="${PAPER}" stroke="${pen}" stroke-width="1.2"/><text x="${X + 81}" y="${G - 71}" font-family="Georgia,serif" font-size="12" font-weight="700" fill="${pen}" text-anchor="middle">LOT</text><text x="${X + 81}" y="${G - 61}" font-family="Georgia,serif" font-size="8" fill="${pen}" text-anchor="middle">FOR SALE</text>` +
      pine(X - 180, G, 1.2) + pine(X - 146, G, 0.85) + pine(X + 340, G, 1.3) + pine(X + 376, G, 0.9);
  }
  else if (kind === "acreage") fg = house(X + 40, G, 110, 70, mix(brick, PAPER, 0.15)) + L(`M${X - 240} ${G - 14} H${X + 20}` + Array.from({ length: 11 }, (_, k) => ` M${X - 240 + k * 26} ${G} V${G - 18}`).join(""), 1) + pine(X - 280, G, 1.2) + pine(X + 200, G, 1.4) + pine(X + 250, G, 1);
  else if (kind === "townhouse") fg = Array.from({ length: 4 }, (_, k) => house(X - 120 + k * 72, G, 72, 80, k % 2 ? cream : mix(wood, PAPER, 0.3))).join("") + pine(X - 160, G, 1) + pine(X + 200, G, 1.2);
  else if (kind === "mobile") { // mobile-scene-v1: single-wides drawn in elevation, siding lines, lattice skirting
    const mob = (x: number, w: number, c: string) => { let m = `<rect x="${x}" y="${G - 50}" width="${w}" height="40" fill="${c}" stroke="${pen}" stroke-width="1.2"/>` + L(`M${x - 4} ${G - 50} H${x + w + 4}`, 1.6);
      for (let k = 1; k < 5; k++) m += L(`M${x + 2} ${G - 50 + k * 8} H${x + w - 2}`, 0.4, ` opacity=".45"`);
      m += `<rect x="${x + 2}" y="${G - 10}" width="${w - 4}" height="10" fill="${PAPER}" stroke="${pen}" stroke-width=".8"/>`; for (let k = 0; k < w - 8; k += 8) m += L(`M${x + 4 + k} ${G - 10} l8 10 M${x + 12 + k} ${G - 10} l-8 10`, 0.4, ` opacity=".5"`);
      for (const f of [0.08, 0.3, 0.74]) m += `<rect x="${(x + w * f).toFixed(1)}" y="${G - 42}" width="${(w * 0.13).toFixed(1)}" height="14" fill="${PAPER}" stroke="${pen}" stroke-width=".9"/>` + L(`M${(x + w * f + w * 0.065).toFixed(1)} ${G - 42} V${G - 28}`, 0.6);
      m += `<rect x="${(x + w * 0.52).toFixed(1)}" y="${G - 46}" width="${(w * 0.09).toFixed(1)}" height="36" fill="${mix(pen, PAPER, 0.5)}" stroke="${pen}" stroke-width=".9"/>` + L(`M${(x + w * 0.49).toFixed(1)} ${G - 6} h${(w * 0.15).toFixed(1)} M${(x + w * 0.51).toFixed(1)} ${G - 2} h${(w * 0.11).toFixed(1)}`, 0.9);
      return m; };
    fg = mob(X - 90, 170, mix(brick, PAPER, 0.2)) + mob(X + 100, 180, cream) + pine(X - 130, G, 1) + pine(X + 320, G, 1.2) + pine(X + 356, G, 0.85);
  }
  else fg = house(X - 40, G - (isWater ? 8 : 0), 96, 64, mix(brick, PAPER, 0.15)) + house(X + 80, G - (isWater ? 12 : 0), 110, 70, cream) + pine(X - 90, G, 1.1) + pine(X + 230, G, 1.3) + pine(X + 268, G, 0.9);
  if (isWater) fg = `<path d="M${X - 140} ${G + 2} C${X - 60} ${G - 22} ${X + 220} ${G - 26} ${X + 340} ${G - 8} V${G + 6} H${X - 140}Z" fill="${mix(P.wallB, P.ridges[1], 0.3)}" stroke="${pen}" stroke-width="1.1"/>` + fg + `<path d="M${X - 300} ${G + 26} h44 l-6 8 h-32z" fill="${PAPER}" stroke="${pen}" stroke-width="1"/>` + L(`M${X - 280} ${G + 26} V${G - 14}`, 1) + `<path d="M${X - 278} ${G - 12} L${X - 258} ${G + 22} H${X - 278}Z" fill="${PAPER}" stroke="${pen}" stroke-width="1"/>`;
  const birds = Array.from({ length: 6 }, (_, k) => { const x = -1400 + r() * 2100, y = 40 + r() * 60; return L(`M${x - 6} ${y} q3 -4 6 0 q3 -4 6 0`, 0.9); }).join("");
  const su = sunAt(seed); const sunL = `<circle cx="${su.x}" cy="${su.y}" r="${su.r}" fill="${mix(P.sun, PAPER, 0.45)}" stroke="${pen}" stroke-width="1"/>`;
  if (bare) fg = ""; // fernie-styles-v1
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="-9000" y="0" width="10200" height="${H}" fill="${PAPER}"/>${sunL}${birds}<!--lmb-->${art}<g class="subj"><!--lmf-->${fg}</g></svg>`;
}

// paperScene: cut-paper layers stacked back to front, each casting a soft shadow, with paper grain over the top.
export function paperScene(kind: string, seed: number, accent: string, place = "", bare = false): string { // fernie-styles-v1: bare = no houses (the page draws its own)
  const P = palette(accent);
  const r = rng(seed + 11);
  const sid = "pp" + (seed % 9973);
  const isMountain = /^fernie$|whistler|revelstoke|golden|rossland|nelson|kimberley|sparwood|sun-peaks/i.test(place) || kind === "guides";
  const isWater = kind === "waterfront";
  const sky = P.sky, sun = P.sun;
  // a cut edge: a smooth rolling line with a slight paper wobble
  let lastPts: number[][] = [];
  const edge = (base: number, amp: number, waves: number, peaky: boolean) => {
    const n = 130, ph = r() * 6.28, ph2 = r() * 6.28; let d = ""; lastPts = [];
    for (let i = 0; i <= n; i++) {
      const x = -3000 + (i / n) * (W + 3300);
      const f = (i / n) * 3.6; let y = base - amp * (0.55 + 0.45 * Math.sin(f * waves * 6.28 + ph)) - amp * 0.25 * Math.sin(f * waves * 2.1 * 6.28 + ph2);
      if (peaky) y = base - amp * Math.pow(Math.abs(Math.sin(f * waves * 3.14 + ph)), 2.2) - amp * 0.15 * r();
      y += (r() - 0.5) * 0.8;
      lastPts.push([x, y]);
      d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d + ` L${W + 300} ${H + 20} L-3000 ${H + 20}Z`;
  };
  const sh = ` filter="url(#${sid}s)"`;
  let layers = "";
  const specs: [number, number, number, boolean, string][] = isMountain
    ? [[150, 110, 1.3, true, P.ridges[0]], [182, 72, 1.9, true, P.ridges[1]], [205, 34, 1.4, false, P.ridges[2]], [232, 22, 1.8, false, P.ridges[3]], [262, 14, 1.2, false, P.ridges[4]]]
    : [[170, 34, 1.1, false, P.ridges[0]], [192, 30, 1.6, false, P.ridges[1]], [214, 26, 2.1, false, P.ridges[2]], [240, 20, 1.5, false, P.ridges[3]], [266, 12, 1.2, false, P.ridges[4]]];
    specs.forEach(([base, amp, waves, peaky, fill], i) => {
    if (isWater && i >= 3) return;
    const ed = edge(base, amp, waves, peaky);
    layers += `<path d="${ed}" fill="${fill}"${sh}/><path d="${ed.slice(0, ed.lastIndexOf(" L" + (W + 300)))}" fill="none" stroke="#ffffff" stroke-opacity=".45" stroke-width="1" transform="translate(0 1)"/>`;
    if (peaky && i === 0) { // snow caps cut from white paper, sitting on the real peaks of the back range
      const P = lastPts; for (let k = 1; k < P.length - 1; k++) { const [x, y] = P[k]; if (y < P[k - 1][1] && y < P[k + 1][1] && y < base - amp * 0.6) { const lx = P[k - 1], rx2 = P[k + 1]; const a = 0.45; const L1 = [x + (lx[0] - x) * a, y + (lx[1] - y) * a], R1 = [x + (rx2[0] - x) * a, y + (rx2[1] - y) * a]; layers += `<path d="M${L1[0].toFixed(1)} ${L1[1].toFixed(1)} L${x.toFixed(1)} ${y.toFixed(1)} L${R1[0].toFixed(1)} ${R1[1].toFixed(1)} L${(x + (R1[0] - x) * 0.5).toFixed(1)} ${(R1[1] - 4).toFixed(1)} L${(x + 2).toFixed(1)} ${((y + L1[1]) / 2 + 6).toFixed(1)} L${(x + (L1[0] - x) * 0.5).toFixed(1)} ${(L1[1] - 3).toFixed(1)}Z" fill="#fbf8f2"/>`; } }
    }
  });
  if (isWater) [0, 1, 2].forEach((k) => { layers += `<path d="${edge(236 + k * 18, 5, 2.5 + k, false)}" fill="${P.water[k]}"${sh}/>`; });
  // cut-paper trees: stacked triangles
  const tree = (x: number, y: number, s: number, c: string) => `<g${sh}><rect x="${x - 2}" y="${y - 8 * s}" width="4" height="${8 * s}" fill="${mix(c, "#3a2a1e", 0.5)}"/>` + [0, 1, 2].map((k) => `<path d="M${x} ${y - (58 - k * 14) * s} L${x + (13 + k * 6) * s} ${y - (22 - k * 7) * s} H${x - (13 + k * 6) * s}Z" fill="${c}"/>`).join("") + `</g>`;
  const tc = P.tree, tc2 = P.tree2;
  // cut-paper buildings: flat shapes, windows cut out to show the paper behind
  const cut = P.cut;
  const house = (x: number, y: number, w: number, c: string, roof: string) => `<g${sh}><path d="M${x} ${y} V${y - w * 0.55} H${x + w} V${y}Z" fill="${c}"/><path d="M${x - w * 0.08} ${y - w * 0.53} L${x + w / 2} ${y - w * 0.98} L${x + w * 1.08} ${y - w * 0.53}Z" fill="${roof}"/><rect x="${x + w * 0.14}" y="${y - w * 0.42}" width="${w * 0.2}" height="${w * 0.16}" rx="2" fill="${cut}"/><rect x="${x + w * 0.66}" y="${y - w * 0.42}" width="${w * 0.2}" height="${w * 0.16}" rx="2" fill="${cut}"/><path d="M${x + w * 0.4} ${y} V${y - w * 0.3} Q${x + w / 2} ${y - w * 0.38} ${x + w * 0.6} ${y - w * 0.3} V${y}Z" fill="${cut}"/></g>`;
  const tower = (x: number, y: number, w: number, h: number, c: string) => `<g${sh}><rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${c}"/>` + Array.from({ length: Math.floor(h / 26) }, (_, k) => `<rect x="${x + 8}" y="${y - h + 12 + k * 26}" width="${w - 16}" height="10" rx="2" fill="${cut}"/>`).join("") + `</g>`;
  const G = isWater ? 232 : 252, X = 780 + Math.floor(r() * 50);
  let fg = "";
  if (kind === "condo") fg = tower(X - 40, G, 84, 150, P.wallA) + tower(X + 56, G, 70, 186, P.ridges[3]) + tower(X + 138, G, 96, 118, P.wallB) + tree(X - 70, G + 2, 1, tc) + tree(X + 262, G + 2, 1.2, tc2);
  else if (kind === "lot") { // lot-scene-v1: an empty staked lot with a for-sale sign, trees around the edges
    const flag = (x: number, y: number) => `<rect x="${x - 2.5}" y="${y - 66}" width="5" height="66" fill="${P.roofA}"/><path d="M${x + 2.5} ${y - 66} h30 l-9 10 l9 10 h-30z" fill="${P.wallA}"/>`; // big-pegs-v1
    fg = `<g${sh}><path d="M${X - 120} ${G + 4} L${X - 60} ${G - 34} H${X + 250} L${X + 320} ${G + 4}Z" fill="${mix(P.ridges[1], P.wallB, 0.45)}"/></g>` + `<path d="M${X - 60} ${G - 34} H${X + 250}" stroke="${P.cut}" stroke-width="2" stroke-dasharray="7 7"/>` +
      `<g${sh}>${flag(X - 60, G - 34)}${flag(X + 250, G - 34)}${flag(X - 118, G + 4)}${flag(X + 318, G + 4)}</g>` +
      `<g${sh}><rect x="${X + 86}" y="${G - 84}" width="5" height="70" fill="${P.roofA}"/><rect x="${X + 52}" y="${G - 96}" width="74" height="40" rx="3" fill="${P.cut}"/><text x="${X + 89}" y="${G - 71}" font-family="Georgia,serif" font-size="12" font-weight="700" fill="${P.roofA}" text-anchor="middle">LOT</text><text x="${X + 89}" y="${G - 60}" font-family="Georgia,serif" font-size="9" fill="${P.roofA}" text-anchor="middle">FOR SALE</text></g>` +
      tree(X - 160, G + 2, 1.3, tc) + tree(X - 125, G + 2, 0.9, tc2) + tree(X + 360, G + 2, 1.35, tc) + tree(X + 396, G + 2, 1, tc2);
  }
  else if (kind === "acreage") fg = house(X + 40, G, 120, P.wallA, P.roofA) + `<g${sh}><rect x="${X + 176}" y="${G - 110}" width="30" height="110" rx="15" fill="${P.wallB}"/></g>` + tree(X - 60, G + 2, 1.3, tc) + tree(X - 20, G + 2, 0.9, tc2) + tree(X + 260, G + 2, 1.2, tc);
  else if (kind === "townhouse") { // townhouse-scene-v1: tall two-storey units joined in one row, a gable each
    const uw = 66, uh = 104;
    const unit = (x: number, c: string, rc: string) => `<g${sh}><rect x="${x}" y="${G - uh}" width="${uw}" height="${uh}" fill="${c}"/><path d="M${x - 2} ${G - uh + 1} L${x + uw / 2} ${G - uh - 34} L${x + uw + 2} ${G - uh + 1}Z" fill="${rc}"/>` + [[10, 22], [40, 22], [10, 56], [40, 56]].map(([dx, dy]) => `<rect x="${x + dx}" y="${G - uh + dy}" width="16" height="18" rx="2" fill="${cut}"/>`).join("") + `<path d="M${x + 25} ${G} V${G - 26} Q${x + 33} ${G - 34} ${x + 41} ${G - 26} V${G}Z" fill="${cut}"/></g>`;
    fg = [P.wallA, P.wallB, P.wallC, P.wallB, P.wallA].map((c, k) => unit(X - 100 + k * uw, c, k % 2 ? P.roofB : P.roofA)).join("") + tree(X - 130, G + 2, 1.15, tc) + tree(X + 250, G + 2, 1.25, tc) + tree(X + 282, G + 2, 0.85, tc2);
  }
  else if (kind === "mobile") { // mobile-scene-v1: long, low single-wides on skirting, with steps up to the door
    const mob = (x: number, w: number, c: string) => `<g${sh}><rect x="${x}" y="${G - 52}" width="${w}" height="42" rx="3" fill="${c}"/><rect x="${x - 4}" y="${G - 56}" width="${w + 8}" height="7" rx="2" fill="${P.roofB}"/><rect x="${x + 4}" y="${G - 10}" width="${w - 8}" height="10" fill="${P.ridges[4]}"/>` + [0.08, 0.3, 0.72].map((f) => `<rect x="${x + w * f}" y="${G - 42}" width="${w * 0.14}" height="14" rx="2" fill="${cut}"/>`).join("") + `<rect x="${x + w * 0.52}" y="${G - 46}" width="${w * 0.09}" height="36" rx="2" fill="${cut}"/><rect x="${x + w * 0.5}" y="${G - 8}" width="${w * 0.14}" height="4" fill="${P.wallB}"/><rect x="${x + w * 0.52}" y="${G - 4}" width="${w * 0.1}" height="4" fill="${P.wallB}"/></g>`;
    fg = mob(X - 70, 170, P.wallA) + mob(X + 120, 180, P.wallB) + tree(X - 100, G + 2, 1.1, tc) + tree(X + 320, G + 2, 1.25, tc) + tree(X + 350, G + 2, 0.85, tc2);
  }
  else fg = house(X - 20, G, 104, P.wallA, P.roofA) + house(X + 104, G - 4, 124, P.wallB, P.roofB) + tree(X - 60, G + 2, 1.2, tc) + tree(X + 262, G + 2, 1.35, tc) + tree(X + 300, G + 2, 0.9, tc2);
  if (isWater) fg = `<path d="M${X - 120} ${G + 10} C${X - 40} ${G - 16} ${X + 260} ${G - 20} ${X + 380} ${G + 2} V${G + 14} H${X - 120}Z" fill="${P.ridges[3]}"${sh}/>` + fg + `<g${sh}><path d="M${X - 300} ${G + 30} h48 l-8 10 h-32z" fill="#fbf8f2"/><path d="M${X - 278} ${G + 28} V${G - 14} L${X - 254} ${G + 24}Z" fill="#fbf8f2"/></g>`;
  if (bare) fg = ""; // fernie-styles-v1
  const clouds = [0, 1, 2, 3, 4].map((k) => { const x = -1700 + k * 520 + r() * 160, y = 44 + r() * 40; return `<path d="M${x} ${y} q14 -22 36 -12 q16 -20 40 -4 q22 -4 24 16 H${x - 6}Z" fill="#fbf8f2"${sh}/>`; }).join("");
  const defs = `<defs><filter id="${sid}s" x="-3100" y="-60" width="4700" height="420" filterUnits="userSpaceOnUse"><feDropShadow dx="0" dy="-1.6" stdDeviation=".7" flood-color="#2b2118" flood-opacity=".34"/></filter><filter id="${sid}g" x="-3000" y="0" width="4500" height="300" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${seed % 97}"/><feColorMatrix type="matrix" values="0 0 0 0 .3  0 0 0 0 .25  0 0 0 0 .2  0 0 0 .045 0"/></filter></defs>`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${defs}<rect x="-3000" y="0" width="${W + 3300}" height="${H}" fill="${sky}"/>${(() => { const su = sunAt(seed); return `<circle cx="${su.x}" cy="${su.y}" r="${su.r}" fill="${sun}"${sh}/>`; })()}${clouds}<!--lmb-->${layers}<g class="subj"><!--lmf-->${fg}</g><rect x="-3000" y="0" width="${W + 3300}" height="${H}" filter="url(#${sid}g)" style="mix-blend-mode:multiply"/></svg>`;
}

// isoScene: an isometric little-world strip: diamond ground tiles with a thick front edge, buildings as 3D blocks.
export function isoScene(kind: string, seed: number, accent: string, place = "", bare = false): string { // fernie-styles-v1: bare = no houses (the page draws its own)
  const P = palette(accent), r = rng(seed + 21);
  const k = 38, ox = 560, oy = 118;
  const pt = (a: number, b: number, z = 0) => [ox + (a - b) * k, oy + (a + b) * k * 0.5 - z];
  const poly = (pts: number[][], fill: string, extra = "") => `<path d="M${pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L")}Z" fill="${fill}"${extra}/>`;
  const shade = (c: string, t: number) => mix(c, t > 0 ? "#ffffff" : "#1b1712", Math.abs(t));
  const box = (a: number, b: number, w: number, d: number, h: number, c: string, z = 0) =>
    (z === 0 && h > 20 ? poly([pt(a + w, b, 0), pt(a + w + h / k * 0.9, b - h / k * 0.3, 0), pt(a + w + h / k * 0.9, b + d - h / k * 0.3, 0), pt(a + w, b + d, 0)], "#1b1712", ` opacity=".1"`) : "") +
    poly([pt(a, b + d, z), pt(a + w, b + d, z), pt(a + w, b + d, z + h), pt(a, b + d, z + h)], shade(c, -0.12)) + // front-left face (b+d side)
    poly([pt(a + w, b, z), pt(a + w, b + d, z), pt(a + w, b + d, z + h), pt(a + w, b, z + h)], shade(c, -0.28)) + // front-right face (a+w side)
    poly([pt(a, b, z + h), pt(a + w, b, z + h), pt(a + w, b + d, z + h), pt(a, b + d, z + h)], shade(c, 0.12)); // top
  const isMountain = /^fernie$|whistler|revelstoke|golden|rossland|nelson|kimberley|sparwood|sun-peaks/i.test(place);
  const isWater = kind === "waterfront";
  // ground: one smooth diorama slab with a straight-cut front edge (no game tiles), a path, soft contact shadows
  const V0 = 2, V1 = 7, TH = 16;
  const topY = oy + V0 * k * 0.5 - 6, frontY = oy + V1 * k * 0.5 + k * 0.5;
  const grass = mix(P.tree2, P.ridges[2], 0.35);
  let ground = `<rect x="-3000" y="${topY}" width="${W + 3300}" height="${frontY - topY}" fill="${shade(grass, 0.06)}"/>`;
  // a gentle lighter band and an iso path running across, so the plane reads as a landscape
  ground += `<path d="M-3000 ${topY + 30} L1500 ${topY + 8} L1500 ${topY + 30} L-3000 ${topY + 52}Z" fill="${shade(grass, 0.14)}" opacity=".6"/>`;
  if (isWater) ground += `<path d="M-3000 ${frontY - 30} L-300 ${frontY - 34} C100 ${frontY - 40} 300 ${frontY - 62} 620 ${frontY - 58} C760 ${frontY - 56} 820 ${frontY - 30} 900 ${frontY} L-3000 ${frontY}Z" fill="${P.water[1]}"/>` + [0, 1, 2].map((i) => `<path d="M${-100 + i * 180} ${frontY - 18 + i * 4} h${70 + i * 20}" stroke="#ffffff" stroke-width="1.5" opacity=".6" stroke-linecap="round"/>`).join("");
  else { const lp = pt(-0.5, 6.5); ground += `<g class="subj"><ellipse cx="${lp[0]}" cy="${lp[1]}" rx="74" ry="20" fill="${P.water[1]}"/><ellipse cx="${lp[0] - 12}" cy="${lp[1] - 4}" rx="34" ry="6" fill="#ffffff" opacity=".25"/></g>`; }
  const edge = `<rect x="-3000" y="${frontY}" width="${W + 3300}" height="${TH}" fill="${shade(isWater ? P.water[2] : P.ridges[4], -0.05)}"/>`;
  // trees: trunk block + two-faced pyramid crown
  const tree = (a: number, b: number, s = 1) => { const g0 = pt(a + 0.5, b + 0.5), c = pt(a + 0.5, b + 0.5, 30 * s), R = 15 * s; return `<ellipse cx="${(g0[0] + 10 * s).toFixed(1)}" cy="${(g0[1] + 2).toFixed(1)}" rx="${(R * 1.1).toFixed(1)}" ry="${(R * 0.4).toFixed(1)}" fill="#1b1712" opacity=".12"/>` + box(a + 0.44, b + 0.44, 0.12, 0.12, 16 * s, "#7a5a40") + `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${R.toFixed(1)}" fill="${shade(P.tree2, -0.05)}"/><path d="M${(c[0] - R).toFixed(1)} ${c[1].toFixed(1)} A${R} ${R} 0 0 0 ${(c[0] + R).toFixed(1)} ${c[1].toFixed(1)} A${R} ${R * 0.6} 0 0 1 ${(c[0] - R).toFixed(1)} ${c[1].toFixed(1)}Z" fill="${shade(P.tree, -0.05)}" opacity=".55"/><circle cx="${(c[0] - R * 0.35).toFixed(1)}" cy="${(c[1] - R * 0.35).toFixed(1)}" r="${(R * 0.28).toFixed(1)}" fill="#ffffff" opacity=".22"/>`; };
  const roof = (a: number, b: number, w: number, d: number, h: number, rh: number, c: string) => { // gable along a
    const p1 = pt(a, b + d / 2, h + rh), p2 = pt(a + w, b + d / 2, h + rh);
    return poly([pt(a, b + d, h), pt(a + w, b + d, h), p2, p1], shade(c, -0.05)) + poly([pt(a + w, b, h), pt(a + w, b + d, h), p2], shade(c, -0.3));
  };
  const winRows = (a: number, b: number, w: number, d: number, h: number) => { let s = ""; for (let z = 16; z < h - 10; z += 22) { for (let i = 0.22; i < w - 0.2; i += 0.42) s += poly([pt(a + i, b + d, z), pt(a + i + 0.24, b + d, z), pt(a + i + 0.24, b + d, z + 11), pt(a + i, b + d, z + 11)], P.cut, ` opacity=".85"`); for (let i = 0.22; i < d - 0.2; i += 0.42) s += poly([pt(a + w, b + i, z), pt(a + w, b + i + 0.24, z), pt(a + w, b + i + 0.24, z + 11), pt(a + w, b + i, z + 11)], P.cut, ` opacity=".6"`); } return s; };
  const house = (a: number, b: number, c: string, rc: string) => box(a, b, 1.2, 0.9, 34, c) + roof(a - 0.05, b - 0.05, 1.3, 1, 34, 26, rc) + poly([pt(a + 0.5, b + 0.9, 0), pt(a + 0.72, b + 0.9, 0), pt(a + 0.72, b + 0.9, 14), pt(a + 0.5, b + 0.9, 14)], shade(rc, -0.2));
  // objects placed by (u, v) so they sit on the band; drawn back to front
  const at = (u: number, v: number) => [(u + v) / 2, (v - u) / 2];
  const objs: [number, string][] = [];
  const put = (u: number, v: number, f: (a: number, b: number) => string) => { const [a, b] = at(u, v); objs.push([v * 100 + u, f(a, b)]); };
  if (kind === "condo") { put(4, 4, (a, b) => box(a, b, 1.5, 1.3, 120, P.wallA) + winRows(a, b, 1.5, 1.3, 120)); put(8, 4, (a, b) => box(a, b, 1.3, 1.3, 160, P.ridges[3]) + winRows(a, b, 1.3, 1.3, 160)); put(12, 4, (a, b) => box(a, b, 1.6, 1.2, 90, P.wallB) + winRows(a, b, 1.6, 1.2, 90)); }
  else if (kind === "lot") { // lot-scene-v1: a staked, cleared plot with a sign
    const [a0, b0] = at(3, 3);
    objs.push([250, poly([pt(a0, b0), pt(a0 + 3.2, b0), pt(a0 + 3.2, b0 + 2), pt(a0, b0 + 2)], shade(P.wallB, 0.05), ` stroke="${P.cut}" stroke-width="2" stroke-dasharray="8 6"`)]);
    const stake = (a: number, b: number) => box(a - 0.05, b - 0.05, 0.1, 0.1, 48, P.roofA) + (() => { const t = pt(a, b, 48); return `<path d="M${t[0]} ${t[1]} h26 l-8 9 l8 9 h-26z" fill="${P.wallA}"/>`; })(); // big-pegs-v1
    put(3, 3, () => stake(a0, b0)); put(4, 3, () => stake(a0 + 3.2, b0)); put(3, 7, () => stake(a0, b0 + 2)); put(5, 7, () => stake(a0 + 3.2, b0 + 2));
    put(4, 5, () => box(a0 + 1.6, b0 + 1, 0.05, 0.05, 30, P.roofA) + box(a0 + 1.35, b0 + 1, 0.55, 0.06, 20, P.cut, 30));
  }
  else if (kind === "acreage") { put(6, 4, (a, b) => box(a, b, 1.8, 1.2, 40, P.wallA) + roof(a - 0.05, b - 0.05, 1.9, 1.3, 40, 30, P.roofA)); put(11, 4, (a, b) => box(a, b, 0.5, 0.5, 80, P.wallB)); }
  else if (kind === "townhouse") { // townhouse-scene-v1: an attached row, each unit its own colour and roof
    const cols = [P.wallA, P.wallB, P.wallC, P.wallB, P.wallA];
    put(4, 4, (a, b) => cols.map((c, k) => box(a + k * 0.75, b, 0.75, 1, 40, c) + roof(a + k * 0.75 - 0.02, b - 0.05, 0.79, 1.1, 40, 24, k % 2 ? P.roofB : P.roofA) + poly([pt(a + k * 0.75 + 0.25, b + 1, 0), pt(a + k * 0.75 + 0.45, b + 1, 0), pt(a + k * 0.75 + 0.45, b + 1, 16), pt(a + k * 0.75 + 0.25, b + 1, 16)], shade(P.roofA, -0.2)) + poly([pt(a + k * 0.75 + 0.15, b + 1, 24), pt(a + k * 0.75 + 0.6, b + 1, 24), pt(a + k * 0.75 + 0.6, b + 1, 33), pt(a + k * 0.75 + 0.15, b + 1, 33)], P.cut, ` opacity=".85"`)).join(""));
  }
  else if (kind === "mobile") { // mobile-scene-v1: long low single-wides on a thin skirting
    const mob = (a: number, b: number, c: string) => box(a, b, 2.4, 0.8, 4, P.ridges[4]) + box(a, b, 2.4, 0.8, 20, c, 4) + box(a - 0.04, b - 0.04, 2.48, 0.88, 3, P.roofB, 24) + [0.25, 1.0, 1.8].map((i) => poly([pt(a + i, b + 0.8, 12), pt(a + i + 0.3, b + 0.8, 12), pt(a + i + 0.3, b + 0.8, 19), pt(a + i, b + 0.8, 19)], P.cut, ` opacity=".85"`)).join("");
    put(3, 4, (a, b) => mob(a, b, P.wallA)); put(8, 5, (a, b) => mob(a, b, P.wallB)); put(13, 4, (a, b) => mob(a, b, P.wallC)); }
  else { put(3, 4, (a, b) => house(a, b, P.wallA, P.roofA)); put(7, 5, (a, b) => house(a, b, P.wallB, P.roofB)); put(11, 4, (a, b) => house(a, b, P.wallC, P.roofA)); }
  if (bare) objs.length = 0; // fernie-styles-v1
  for (let i = 0; i < 46; i++) { const u = Math.round(-66 + r() * 84), v = 3 + Math.floor(r() * 3); if (((u + v) % 2)) continue; const [a, b] = at(u, v); if (isWater && v >= 5 && u < 6) continue; if (!isWater && u > -10 && u < -1 && v >= 3) continue; if (u > 1 && u < 14) continue; objs.push([v * 100 + u, tree(a, b, 0.7 + r() * 0.5)]); }
  if (isWater) { const [a, b] = at(-8, 6); objs.push([800, poly([pt(a, b + 0.3, 2), pt(a + 0.8, b + 0.3, 2), pt(a + 0.65, b + 0.6, 0), pt(a + 0.15, b + 0.6, 0)], "#ffffff") + poly([pt(a + 0.4, b + 0.3, 4), pt(a + 0.4, b + 0.3, 40), pt(a + 0.75, b + 0.3, 6)], "#fbf8f2")]); }
  objs.sort((x, y) => x[0] - y[0]);
  // backdrop: soft hills (or peaks) behind the slab
  const hills = isMountain
    ? `<path d="M-3000 150 L-2600 80 L-2200 140 L-1800 50 L-1400 130 L-1000 70 L-600 140 L-300 150 L60 60 L180 120 L330 30 L470 110 L640 50 L800 120 L960 40 L1120 110 L1500 90 V200 H-3000Z" fill="${P.ridges[0]}"/><path d="M300 52 L330 30 L360 50 L345 46 L330 54Z M610 72 L640 50 L668 70 L640 64Z M930 62 L960 40 L990 62 L960 56Z" fill="#ffffff" opacity=".85"/>`
    : `<path d="M-3000 120 C-2400 100 -1800 135 -1200 115 C-800 100 -500 130 -300 140 C-100 90 100 110 300 100 C500 80 700 120 900 95 C1100 75 1300 110 1500 100 V200 H-3000Z" fill="${P.ridges[0]}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="-3000" y="0" width="${W + 3300}" height="${H}" fill="${P.sky}"/>${(() => { const su = sunAt(seed); return `<circle cx="${su.x}" cy="${su.y}" r="${su.r}" fill="${P.sun}"/>`; })()}<!--lmb-->${hills}${edge}${ground}<g class="subj"><!--lmf-->${objs.map((o) => o[1]).join("")}</g></svg>`;
}

// risoScene: a two-ink risograph print: brand ink + a complementary ink, halftone dots for tone, slightly off-register.
// riso-match-v1: the two inks follow the brand colour itself (its saturation and lightness), greys print charcoal + terracotta
export function risoInks(accent: string) { const [h0, s0, l0] = toHsl(accent || "#2f6f73"); const grey = s0 < 0.12; const A1 = grey ? hsl2(h0, s0, Math.min(0.4, Math.max(0.24, l0))) : hsl2(h0, Math.max(0.35, Math.min(0.75, s0)), Math.min(0.45, Math.max(0.3, l0))); const c = (h0 + 180) % 360; const bh = grey ? 14 : c > 60 && c < 120 ? 38 : c >= 120 && c < 180 ? 205 : c > 260 && c < 345 ? 356 : c; const B1 = hsl2(bh, grey ? 0.5 : Math.max(0.45, Math.min(0.8, s0 * 1.2)), 0.6); return { A1, B1 }; }
export function risoScene(kind: string, seed: number, accent: string, place = "", bare = false): string { // fernie-styles-v1: bare = no houses (the page draws its own)
  const P = palette(accent), r = rng(seed + 33), id = "rs" + (seed % 9973) + "x" + Math.round(P.h);
  const { A1, B1 } = risoInks(accent), paper = "#f4efe3"; // riso-match-v1
  const dots = (n: string, c: string, rad: number, step: number, ang: number) => `<pattern id="${id}${n}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(${ang})"><circle cx="${step / 2}" cy="${step / 2}" r="${rad}" fill="${c}"/></pattern>`;
  const defs = `<defs>${dots("a1", A1, 1.1, 5, 15)}${dots("a2", A1, 1.9, 5, 15)}${dots("a3", A1, 2.5, 5, 15)}${dots("b1", B1, 1.2, 5, 75)}${dots("b2", B1, 2.1, 5, 75)}<filter id="${id}g" x="-3000" y="0" width="4500" height="300" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="${seed % 97}"/><feColorMatrix type="matrix" values="0 0 0 0 .2  0 0 0 0 .18  0 0 0 0 .15  0 0 0 .12 0"/></filter><filter id="${id}r" x="-3100" y="-40" width="4700" height="380" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="${seed % 31}"/><feDisplacementMap in="SourceGraphic" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter></defs>`;
  const isMountain = /^fernie$|whistler|revelstoke|golden|rossland|nelson|kimberley|sparwood|sun-peaks/i.test(place), isWater = kind === "waterfront";
  const roll = (base: number, amp: number, waves: number) => { let d = ""; const ph = r() * 6.28; for (let i = 0; i <= 75; i++) { const x = -3000 + i * 60, y = base - amp * (0.5 + 0.5 * Math.sin(i * waves * 0.4 + ph)); d += `${i ? "L" : "M"}${x} ${y.toFixed(1)}`; } return d + ` L1500 320 L-3000 320Z`; };
  const peaks = `<path d="M-3000 170 L-2600 70 L-2250 150 L-1900 55 L-1500 140 L-1100 65 L-700 150 L-300 170 L40 60 L170 140 L320 40 L470 130 L650 55 L820 140 L980 50 L1140 130 L1500 110 V320 H-3000Z"`;
  // ink A layer (brand): land in halftone densities, solid ground
  let inkA = (isMountain ? `${peaks} fill="url(#${id}a1)"/>` : `<path d="${roll(150, 30, 1.2)}" fill="url(#${id}a1)"/>`) + `<path d="${roll(200, 26, 1.7)}" fill="url(#${id}a2)"/>` + (isWater ? `<rect x="-3000" y="238" width="4500" height="80" fill="url(#${id}a3)"/>` : `<path d="${roll(250, 14, 2.3)}" fill="${A1}"/>`);
  // ink B layer (complement): sun, buildings, a few accents
  const su = sunAt(seed);
  let inkB = `<circle cx="${su.x}" cy="${su.y}" r="${Math.round(su.r * 1.45)}" fill="url(#${id}b2)"/><circle cx="${su.x}" cy="${su.y}" r="${su.r}" fill="${B1}"/>`;
  const inkB0 = inkB; // fernie-styles-v1
  const G = isWater ? 240 : 252, X = 760 + r() * 60;
  const house = (x: number, w: number, solid: boolean) => `<path d="M${x} ${G} V${G - w * 0.55} L${x + w / 2} ${G - w * 0.98} L${x + w} ${G - w * 0.55} V${G}Z" fill="${solid ? B1 : `url(#${id}b2)`}"/>`;
  const tower = (x: number, w: number, h: number, solid: boolean) => `<rect x="${x}" y="${G - h}" width="${w}" height="${h}" fill="${solid ? B1 : `url(#${id}b2)`}"/>`;
  let winA = "";
  if (kind === "condo") { inkB += tower(X - 40, 80, 150, true) + tower(X + 50, 70, 190, false) + tower(X + 130, 96, 120, true); for (const [x, w, h] of [[X - 40, 80, 150], [X + 50, 70, 190], [X + 130, 96, 120]]) for (let y = G - h + 14; y < G - 14; y += 22) winA += `<rect x="${x + 10}" y="${y}" width="${w - 20}" height="8" fill="${A1}"/>`; }
  else if (kind === "lot") { // lot-scene-v1: a halftone plot, stakes with flags, a sign
    inkB += `<path d="M${X - 120} ${G + 4} L${X - 60} ${G - 30} H${X + 250} L${X + 320} ${G + 4}Z" fill="url(#${id}b1)"/>` + [[X - 60, G - 30], [X + 250, G - 30], [X - 118, G + 4], [X + 318, G + 4]].map(([x, y]) => `<rect x="${x - 2.5}" y="${y - 62}" width="5" height="62" fill="${B1}"/><path d="M${x + 2.5} ${y - 62} h28 l-9 10 l9 10 h-28z" fill="${B1}"/>`).join("") + `<rect x="${X + 52}" y="${G - 96}" width="74" height="40" fill="${B1}"/><rect x="${X + 86}" y="${G - 56}" width="5" height="52" fill="${B1}"/>`;
    winA += `<text x="${X + 89}" y="${G - 72}" font-family="Georgia,serif" font-size="13" font-weight="700" fill="${paper}" text-anchor="middle">LOT</text><text x="${X + 89}" y="${G - 61}" font-family="Georgia,serif" font-size="9" fill="${paper}" text-anchor="middle">FOR SALE</text><path d="M${X - 60} ${G - 30} H${X + 250}" stroke="${A1}" stroke-width="2" stroke-dasharray="7 6"/>`;
  }
  else if (kind === "acreage") { inkB += house(X + 20, 130, true) + `<rect x="${X + 170}" y="${G - 110}" width="30" height="110" rx="15" fill="url(#${id}b2)"/>`; winA += `<rect x="${X + 70}" y="${G - 46}" width="30" height="46" fill="${A1}"/>`; }
  else if (kind === "townhouse") { // townhouse-scene-v1: one attached row, a gable per unit, alternating inks
    const uw = 64;
    for (let k = 0; k < 5; k++) { const x = X - 90 + k * uw; inkB += `<path d="M${x} ${G} V${G - 86} L${x + uw / 2} ${G - 118} L${x + uw} ${G - 86} V${G}Z" fill="${k % 2 ? `url(#${id}b2)` : B1}"/>`; winA += `<rect x="${x + 10}" y="${G - 74}" width="16" height="16" fill="${A1}"/><rect x="${x + 38}" y="${G - 74}" width="16" height="16" fill="${A1}"/><rect x="${x + 24}" y="${G - 40}" width="16" height="40" fill="${A1}"/>`; }
    winA += `<rect x="${X - 94}" y="${G - 90}" width="${5 * uw + 8}" height="5" fill="${A1}"/>`;
  }
  else if (kind === "mobile") { // mobile-scene-v1
    for (const [x, w, solid] of [[X - 70, 170, true], [X + 120, 180, false]] as [number, number, boolean][]) { inkB += `<rect x="${x}" y="${G - 52}" width="${w}" height="44" fill="${solid ? B1 : `url(#${id}b2)`}"/><rect x="${x - 4}" y="${G - 56}" width="${w + 8}" height="6" fill="${B1}"/>`; winA += [0.08, 0.3, 0.72].map((f) => `<rect x="${x + w * f}" y="${G - 42}" width="${w * 0.14}" height="13" fill="${A1}"/>`).join("") + `<rect x="${x + w * 0.52}" y="${G - 46}" width="${w * 0.09}" height="38" fill="${A1}"/><rect x="${x + 4}" y="${G - 8}" width="${w - 8}" height="8" fill="url(#${id}a2)"/>`; }
  }
  else { inkB += house(X - 20, 100, true) + house(X + 100, 124, false) + house(X + 240, 90, true); for (const [x, w] of [[X - 20, 100], [X + 100, 124], [X + 240, 90]]) winA += `<rect x="${x + w * 0.4}" y="${G - w * 0.3}" width="${w * 0.2}" height="${w * 0.3}" fill="${A1}"/><rect x="${x + w * 0.12}" y="${G - w * 0.45}" width="${w * 0.18}" height="${w * 0.14}" fill="${A1}"/><rect x="${x + w * 0.7}" y="${G - w * 0.45}" width="${w * 0.18}" height="${w * 0.14}" fill="${A1}"/>`; }
  // riso-front-v1: the homes print last, on their own patch of bare paper, so the hills never show through them
  let homes = bare ? "" : inkB.slice(inkB0.length);
  inkB = inkB0;
  if (bare) winA = ""; // fernie-styles-v1
  const pine = (x: number, s: number) => `<path d="M${x} ${G - 64 * s} L${x + 20 * s} ${G} H${x - 20 * s}Z" fill="${A1}"/>`;
  inkA += `<g class="subj">${pine(X - 70, 1.1) + pine(X + 360, 1.2) + pine(X + 392, 0.8)}</g>` + pine(160 + r() * 200, 0.7) + pine(300 + r() * 200, 0.9) + Array.from({ length: 8 }, () => pine(-2200 + r() * 2300, 0.6 + r() * 0.6)).join("");
  if (isWater) homes += `<path d="M${X - 260} ${G + 22} h50 l-8 10 h-34z M${X - 236} ${G + 20} V${G - 22} L${X - 210} ${G + 16}Z" fill="${B1}"/>`;
  if (isWater) inkB += Array.from({ length: 9 }, (_, i) => `<rect x="${(-1600 + r() * 2500).toFixed(0)}" y="${G + 12 + (i % 5) * 11}" width="${(60 + r() * 140).toFixed(0)}" height="2.5" fill="${B1}"/>`).join("");
  // print: each ink multiplies onto the paper; ink B is nudged off-register
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${defs}<rect x="-3000" y="0" width="${W + 3300}" height="${H}" fill="${paper}"/><g filter="url(#${id}r)" style="mix-blend-mode:multiply" opacity=".92"><!--lmb-->${inkA}</g><g filter="url(#${id}r)" transform="translate(2.5 -1.5)" style="mix-blend-mode:multiply" opacity=".88">${inkB}</g><g class="riso-front" filter="url(#${id}r)"><g class="subj">${homes.replace(/fill="[^"]*"/g, `fill="${paper}"`)}<g transform="translate(1.2 -.8)">${homes}</g>${winA}<!--lmf--></g></g><rect x="-3000" y="0" width="${W + 3300}" height="${H}" filter="url(#${id}g)" style="mix-blend-mode:multiply"/></svg>`;
}


// banner-style-v1: one entry point for the new styles. Mid-century stays in heroArt (with the palette passed in).
export const BANNER_STYLES: [string, string][] = [["midcentury", "Mid-century"], ["paper", "Layered paper"], ["linework", "Architectural linework"], ["isometric", "Isometric"], ["riso", "Risograph"]];
export function styledScene(style: string, kind: string, seed: number, accent: string, place = "", bare = false): { svg: string; bg: string; ink: string } | null {
  const P = palette(accent || "#2f6f73");
  if (style === "paper") return { svg: paperScene(kind, seed, accent, place, bare), bg: P.sky, ink: P.ridges[4] };
  if (style === "linework") return { svg: lineScene(kind, seed, accent, place, bare), bg: PAPER, ink: P.ridges[4] };
  if (style === "isometric") return { svg: isoScene(kind, seed, accent, place, bare), bg: P.sky, ink: P.ridges[4] };
  if (style === "riso") return { svg: risoScene(kind, seed, accent, place, bare), bg: "#f4efe3", ink: risoInks(accent).A1 };
  return null;
}
