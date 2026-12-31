// island-scenes-v1: the Gulf Islands get banners of their own: open water, neighbouring islands, arbutus trees, and a scene for
// each island drawn from something really there. Same 1200x300 frame as heroArt.ts, drawn far to the left for wide screens.
// Works in every banner style; colours come from the site's brand colour. An island not listed here gets the general shoreline scene.
import { palette, risoInks } from "./heroStyles";

const hx = (c: string) => { let m = String(c).trim(); if (/^#[0-9a-f]{3}$/i.test(m)) m = "#" + m.slice(1).split("").map((x) => x + x).join(""); const n = /^#[0-9a-f]{6}$/i.test(m) ? parseInt(m.slice(1), 16) : 0x777777; return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a: string, b: string, t: number) => { const x = hx(a), y = hx(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const lum = (c: string) => { const [r, g, b] = hx(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const norm = (s: unknown) => String(s || "").trim().toLowerCase().replace(/[\s_]+/g, "-");

export const isIslandPlace = (place = "", slug = "") => norm(place) === "gulf-islands" || (norm(place) === "nanaimo" && norm(slug) === "protection-island");

// fixed natural colours, restyled below
const INK = "#3c4642", CREAM = "#efe6d3", WHITE = "#fbf8f2", CEDAR = "#a8744c", CEDAR2 = "#8c5c3b", ROOF = "#5e6b73", RED = "#b4483a", GLASS = "#cfdfe2", DOOR = "#6e4f38";
const ROCK = "#c4ad8a", ROCK2 = "#a89070", GRASS = "#a9b07a", FIR = "#4f7058", FIR2 = "#678a6b", ARB = "#b8623c", LEAF = "#7c9a5e", DARK = "#2f3a3c";
const st = `stroke="${INK}" stroke-width="2"`, sw = `stroke="${INK}" stroke-width="1.5"`;
const r1 = (n: number) => Math.round(n * 10) / 10;

const rect = (x: number, y: number, w: number, h: number, f: string, s = sw) => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${f}" ${s}/>`;
const path = (d: string, f: string, s = st) => `<path d="${d}" fill="${f}" ${s}/>`;
const line = (d: string, w = 1.5, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

// a Douglas fir in three tiers
const fir = (x: number, y: number, s = 1, f = FIR) => rect(x - 2.5 * s, y - 14 * s, 5 * s, 14 * s, CEDAR2, `stroke="${INK}" stroke-width="1"`) +
  path(`M${x} ${r1(y - 92 * s)} L${r1(x + 11 * s)} ${r1(y - 64 * s)} H${r1(x + 6 * s)} L${r1(x + 17 * s)} ${r1(y - 38 * s)} H${r1(x + 9 * s)} L${r1(x + 22 * s)} ${r1(y - 12 * s)} H${r1(x - 22 * s)} L${r1(x - 9 * s)} ${r1(y - 38 * s)} H${r1(x - 17 * s)} L${r1(x - 6 * s)} ${r1(y - 64 * s)} H${r1(x - 11 * s)}Z`, f, `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`);
// an arbutus: bare red trunk leaning toward the water, leaves in loose clumps (dir -1 leans left)
const arbutus = (x: number, y: number, s = 1, dir = -1) => {
  const X = (n: number) => r1(x + n * s * dir), Y = (n: number) => r1(y - n * s);
  const clump = (a: number, b: number, w: number, h: number) => `<ellipse cx="${X(a)}" cy="${Y(b)}" rx="${r1(w * s)}" ry="${r1(h * s)}" fill="${LEAF}" stroke="${INK}" stroke-width="1.5"/>`;
  return line(`M${X(0)} ${Y(0)} C${X(2)} ${Y(22)} ${X(20)} ${Y(30)} ${X(24)} ${Y(56)} M${X(14)} ${Y(30)} C${X(8)} ${Y(44)} ${X(-6)} ${Y(46)} ${X(-10)} ${Y(62)} M${X(22)} ${Y(46)} C${X(32)} ${Y(52)} ${X(40)} ${Y(52)} ${X(46)} ${Y(60)}`, r1(5 * s), ARB) +
    clump(-12, 68, 19, 12) + clump(46, 64, 18, 11) + clump(22, 74, 24, 15);
};
// a gabled cabin: base y, width w, optional deck
const cabin = (x: number, y: number, w: number, f = CEDAR, roof = ROOF, deck = false) => {
  const h = w * 0.46, p = w * 0.36;
  return (deck ? rect(x - w * 0.3, y - 10, w * 0.34, 5, CEDAR2) + line(`M${r1(x - w * 0.28)} ${y - 5} V${y + 6} M${r1(x - w * 0.12)} ${y - 5} V${y + 6} M${r1(x - w * 0.3)} ${y - 24} H${r1(x)} M${r1(x - w * 0.3)} ${y - 24} V${y - 10} M${r1(x - w * 0.15)} ${y - 24} V${y - 10}`) : "") +
    path(`M${x} ${y} V${r1(y - h)} L${r1(x + w / 2)} ${r1(y - h - p)} L${x + w} ${r1(y - h)} V${y}Z`, f) +
    path(`M${r1(x - 8)} ${r1(y - h + 5)} L${r1(x + w / 2)} ${r1(y - h - p - 7)} L${r1(x + w + 8)} ${r1(y - h + 5)} L${r1(x + w + 3)} ${r1(y - h + 9)} L${r1(x + w / 2)} ${r1(y - h - p + 3)} L${r1(x - 3)} ${r1(y - h + 9)}Z`, roof, sw) +
    rect(x + w * 0.12, y - h * 0.78, w * 0.26, h * 0.42, GLASS) + rect(x + w * 0.66, y - h * 0.78, w * 0.2, h * 0.42, GLASS) + rect(x + w * 0.44, y - h * 0.72, w * 0.16, h * 0.72, DOOR);
};
const sail = (x: number, y: number, s = 1, up = true) => line(`M${x} ${y - 6 * s} V${r1(y - 78 * s)}`, 1.5) +
  (up ? path(`M${r1(x + 3 * s)} ${r1(y - 76 * s)} L${r1(x + 32 * s)} ${r1(y - 12 * s)} H${r1(x + 3 * s)}Z`, WHITE, `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`) + path(`M${r1(x - 3 * s)} ${r1(y - 66 * s)} L${r1(x - 22 * s)} ${r1(y - 12 * s)} H${r1(x - 3 * s)}Z`, CREAM, `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`) : line(`M${x} ${r1(y - 18 * s)} H${r1(x + 26 * s)} M${x} ${r1(y - 78 * s)} L${r1(x + 30 * s)} ${r1(y - 8 * s)} M${x} ${r1(y - 78 * s)} L${r1(x - 24 * s)} ${r1(y - 8 * s)}`, 1)) +
  path(`M${r1(x - 28 * s)} ${r1(y - 9 * s)} H${r1(x + 36 * s)} L${r1(x + 28 * s)} ${r1(y + 5 * s)} H${r1(x - 20 * s)}Z`, WHITE, `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`);
const skiff = (x: number, y: number, f = RED) => path(`M${x} ${y - 13} H${x + 58} L${x + 48} ${y} H${x + 9}Z`, f, sw) + line(`M${x + 16} ${y - 13} V${y - 8} M${x + 36} ${y - 13} V${y - 8}`);
const dock = (x: number, y: number, w: number) => rect(x, y - 6, w, 6, CEDAR2) + Array.from({ length: Math.max(2, Math.round(w / 34)) }, (_, i, ) => rect(x + 6 + i * ((w - 16) / (Math.max(2, Math.round(w / 34)) - 1)), y - 14, 4, 30, CEDAR2, `stroke="${INK}" stroke-width="1"`)).join("");
// open-ended car ferry, seen side on
const ferry = (x: number, y: number, s = 1) => { const X = (n: number) => r1(x + n * s), Y = (n: number) => r1(y - n * s); const R = (a: number, b: number, w: number, h: number, f: string) => rect(X(a), Y(b), w * s, h * s, f);
  return path(`M${X(0)} ${Y(20)} H${X(190)} L${X(178)} ${Y(0)} H${X(12)}Z`, WHITE, sw) + R(6, 13, 178, 4, "#3f6f93") + R(26, 42, 138, 22, WHITE) + Array.from({ length: 6 }, (_, i) => R(34 + i * 21, 38, 14, 12, DARK)).join("") + R(54, 58, 82, 16, WHITE) + Array.from({ length: 7 }, (_, i) => R(59 + i * 10.6, 54, 7, 6, GLASS)).join("") + R(78, 70, 30, 12, WHITE) + R(82, 67, 22, 5, DARK) + R(118, 72, 12, 14, "#3f6f93"); };
const orca = (x: number, y: number, s = 1) => { const X = (n: number) => r1(x + n * s), Y = (n: number) => r1(y - n * s);
  return path(`M${X(0)} ${Y(0)} C${X(14)} ${Y(16)} ${X(34)} ${Y(22)} ${X(48)} ${Y(22)} C${X(52)} ${Y(40)} ${X(54)} ${Y(54)} ${X(48)} ${Y(66)} C${X(64)} ${Y(56)} ${X(72)} ${Y(38)} ${X(74)} ${Y(21)} C${X(92)} ${Y(17)} ${X(108)} ${Y(8)} ${X(116)} ${Y(0)}Z`, DARK, `stroke="${INK}" stroke-width="1"`) + `<ellipse cx="${X(22)}" cy="${Y(10)}" rx="${r1(7 * s)}" ry="${r1(3 * s)}" fill="${WHITE}" transform="rotate(-18 ${X(22)} ${Y(10)})"/>` + `<path d="M${X(76)} ${Y(17)} C${X(84)} ${Y(14)} ${X(90)} ${Y(10)} ${X(94)} ${Y(6)} L${X(78)} ${Y(9)}Z" fill="#aab4b4"/>` +
    line(`M${X(-12)} ${Y(-3)} H${X(130)}`, 2, WHITE); };
const sheep = (x: number, y: number, s = 1) => { const X = (n: number) => r1(x + n * s), Y = (n: number) => r1(y - n * s); return line(`M${X(8)} ${Y(8)} V${Y(0)} M${X(14)} ${Y(8)} V${Y(0)} M${X(26)} ${Y(8)} V${Y(0)} M${X(31)} ${Y(8)} V${Y(0)}`, r1(2.4 * s), DARK) + `<ellipse cx="${X(20)}" cy="${Y(15)}" rx="${r1(17 * s)}" ry="${r1(10 * s)}" fill="${WHITE}" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${X(2)}" cy="${Y(19)}" rx="${r1(6 * s)}" ry="${r1(5 * s)}" fill="${DARK}"/>`; };
const stall = (x: number, y: number, w: number, c: string) => rect(x + 3, y - 46, 3, 46, CEDAR2) + rect(x + w - 6, y - 46, 3, 46, CEDAR2) + rect(x, y - 20, w, 20, CEDAR) + path(`M${x - 6} ${y - 46} L${x + w / 2} ${y - 72} L${x + w + 6} ${y - 46}Z`, c, sw) + path(`M${r1(x + w * 0.3)} ${y - 46} L${x + w / 2} ${y - 72} L${r1(x + w * 0.7)} ${y - 46}Z`, WHITE, `stroke="${INK}" stroke-width="1"`) + [0.2, 0.4, 0.6, 0.8].map((k, i) => `<circle cx="${r1(x + w * k)}" cy="${y - 24}" r="4.5" fill="${[RED, LEAF, "#d9a24a", LEAF][i]}" stroke="${INK}" stroke-width="1"/>`).join("");
// shore: a rock shelf with a grassy top, from x to the right edge. top = height of the ground
const shore = (x: number, top: number, x2 = 1260) => { const m = x2 >= 1200; return path(`M${x - 34} 268 C${x - 14} 262 ${x - 12} ${top + 14} ${x + 16} ${top + 6} L${x + 60} ${top} H${m ? x2 : x2 - 60} ${m ? "" : `L${x2 - 16} ${top + 6} C${x2 + 12} ${top + 14} ${x2 + 14} 262 ${x2 + 34} 268`} ${m ? `V330 H${x - 60} C${x - 52} 300 ${x - 44} 280 ${x - 34} 268` : "V268"}Z`, ROCK, sw) + path(`M${x + 14} ${top + 7} L${x + 60} ${top - 1} H${m ? x2 : x2 - 60} ${m ? `V${top + 9}` : `L${x2 - 14} ${top + 7}`} C${(x + x2) / 2 + 80} ${top + 13} ${x + 160} ${top + 5} ${x + 14} ${top + 7}Z`, GRASS, `stroke="${INK}" stroke-width="1"`) + line(`M${x + 6} ${top + 22} H${x + 74} M${x + 120} ${top + 20} H${x + 210} ${x2 - x > 420 ? `M${x + 300} ${top + 23} H${x + 390}` : ""}`, 1.2, ROCK2); };
const lighthouse = (x: number, y: number) => path(`M${x - 15} ${y} L${x - 10} ${y - 78} C${x - 10} ${y - 94} ${x - 13} ${y - 104} ${x - 18} ${y - 112} H${x + 18} C${x + 13} ${y - 104} ${x + 10} ${y - 94} ${x + 10} ${y - 78} L${x + 15} ${y}Z`, WHITE) + rect(x - 18, y - 119, 36, 7, RED) + rect(x - 10, y - 140, 20, 21, GLASS) + line(`M${x} ${y - 140} V${y - 119}`) + path(`M${x - 14} ${y - 140} L${x} ${y - 155} L${x + 14} ${y - 140}Z`, RED, sw) + rect(x - 5, y - 24, 10, 24, RED) + rect(x - 4, y - 64, 8, 12, DARK) + rect(x - 4, y - 94, 8, 12, DARK);
const redRoof = (x: number, y: number, w: number, h: number) => rect(x, y - h, w, h, WHITE, st) + path(`M${x - 8} ${y - h} L${x + 14} ${y - h - 30} H${x + w - 14} L${x + w + 8} ${y - h}Z`, RED) + Array.from({ length: Math.floor(w / 34) }, (_, i) => rect(x + 12 + i * 34, y - h * 0.72, 14, h * 0.4, GLASS)).join("");

type Scene = { front: string; ferry?: boolean };
const SCENES: Record<string, () => Scene> = {
  // Saturday market stalls and sheep pasture under Mount Maxwell's cliff
  "salt-spring-island": () => ({ ferry: true, front: path("M700 236 C760 206 800 150 850 128 L884 104 L918 100 L930 128 L946 134 L956 172 C1000 176 1040 196 1090 206 C1140 214 1200 214 1260 220 V236Z", FIR2, sw) + path("M918 100 L930 128 L946 134 L956 172 L930 168 L916 136Z", ROCK, sw) + shore(600, 232) + fir(650, 234, .8) + fir(676, 235, .6, FIR2) + stall(716, 236, 72, RED) + stall(806, 236, 72, "#3f6f93") + stall(896, 236, 72, "#c98a3a") + sheep(1006, 242, 1) + sheep(1060, 238, .9) + sheep(1104, 246, 1.05) + arbutus(1164, 236, 1.15) }),
  // the short bridge between North and South Pender
  "pender-island": () => ({ front: shore(960, 212) + shore(560, 212, 760) + line("M742 208 H980 M742 194 H980", 2.5) + Array.from({ length: 13 }, (_, i) => line(`M${744 + i * 19.4} 194 V208`, 1.5)).join("") + rect(738, 208, 246, 9, CEDAR, st) + [786, 860, 934].map((x) => line(`M${x - 8} 217 L${x - 13} 266 M${x + 8} 217 L${x + 13} 266 M${x - 10} 238 L${x + 12} 256 M${x + 10} 238 L${x - 12} 256`, 3.5, CEDAR2)).join("") + fir(590, 216, 1) + fir(622, 214, 1.25) + arbutus(706, 214, .95, 1) + skiff(828, 276, WHITE) + arbutus(1010, 214, 1.05) + cabin(1052, 214, 92, CEDAR) + fir(1166, 214, 1.4) + fir(1192, 216, 1, FIR2) }),
  // Malaspina Galleries: the wave of sandstone hanging over the beach
  "gabriola-island": () => ({ ferry: true, front: path("M590 330 C610 296 640 280 690 274 C740 268 770 268 812 264 C856 258 872 236 862 212 C850 190 800 182 742 184 C706 184 676 180 656 168 C700 158 800 154 900 156 C1000 156 1100 152 1260 154 V330 H590Z", ROCK) + path("M668 178 C740 190 850 188 872 222 C880 244 866 260 820 268 L1000 268 C1010 230 980 184 900 172 C820 166 730 170 668 178Z", ROCK2, `stroke="none"`) + line("M690 172 C760 170 850 164 930 176 C990 188 1020 216 1026 262 M740 176 C820 178 890 180 930 204 C956 222 960 246 954 266 M900 160 C1000 168 1070 190 1120 262", 1.5, CEDAR2) + path("M656 168 C700 156 800 150 900 152 C1000 152 1100 148 1260 150 V160 C1100 160 900 162 780 164 C720 166 690 170 656 168Z", GRASS, sw) + arbutus(786, 156, .95) + fir(870, 154, .9) + fir(896, 154, 1.15, FIR2) + cabin(960, 154, 92, CEDAR, ROOF, true) + fir(1096, 153, 1.1) + arbutus(1160, 153, .9, 1) }),
  // tall bluffs above the pass, boats below
  "galiano-island": () => ({ ferry: true, front: path("M800 270 L812 214 L830 204 L838 150 L860 138 L868 104 C920 92 1000 98 1060 88 C1120 80 1180 84 1260 74 V320 H800Z", ROCK) + line("M846 160 H900 M838 184 H880 M826 214 H902 M880 124 H950 M930 150 H1010 M960 190 H1060 M900 236 H1000 M1080 140 H1150", 1.5, ROCK2) + path("M868 104 C920 90 1000 96 1060 86 C1120 78 1180 82 1260 72 V88 C1160 96 1010 108 868 110Z", GRASS, sw) + arbutus(900, 103, .9) + fir(960, 100, .75) + arbutus(1030, 97, .8, 1) + fir(1090, 92, .7, FIR2) + fir(1116, 90, .9) + fir(1164, 86, .7) + sail(700, 262, 1.15) + sail(604, 236, .7) }),
  // Active Pass Lighthouse at Georgina Point, with the keeper's house
  "mayne-island": () => ({ ferry: true, front: shore(640, 230) + lighthouse(740, 232) + redRoof(806, 234, 116, 38) + line("M930 220 H1080 M944 212 V236 M980 212 V236 M1016 212 V236 M1052 212 V236", 2, WHITE) + arbutus(1010, 236, 1.05) + fir(1090, 235, 1.2) + fir(1120, 236, .9, FIR2) + fir(1160, 234, 1.4) }),
  // East Point: the fog alarm building, and orcas going by
  "saturna-island": () => ({ front: shore(840, 224) + redRoof(910, 226, 104, 40) + line("M1050 226 L1062 140 M1086 226 L1074 140 M1053 204 L1080 180 M1083 204 L1056 180 M1058 172 L1077 156 M1078 172 L1059 156", 2.5) + rect(1058, 122, 20, 18, GLASS) + path("M1054 122 L1068 110 L1082 122Z", RED, sw) + arbutus(1140, 227, 1.1) + fir(1184, 226, 1.2) + orca(610, 262, 1.15) + orca(744, 246, .7) }),
  // the marinas in Telegraph Harbour
  "thetis-island": () => ({ front: shore(960, 226) + dock(640, 252, 350) + sail(676, 262, 1, false) + sail(756, 264, 1.15, false) + sail(844, 262, .95, false) + skiff(890, 266, "#3f6f93") + cabin(1000, 228, 104, WHITE, RED) + rect(1000, 218, 0, 0, RED) + fir(1134, 227, 1.2) + fir(1164, 228, 1.5, FIR2) + arbutus(976, 230, .8) }),
  // no car ferry: a skiff on the beach and cabins in the trees, beside the narrows
  "mudge-island": () => ({ front: path("M430 262 C450 230 480 222 520 220 C560 218 600 236 616 262Z", ROCK2, sw) + fir(490, 224, .7, FIR2) + fir(516, 222, .9, FIR2) + fir(546, 222, .75, FIR2) + line("M640 268 q14 -8 28 0 t28 0 t28 0 M660 284 q14 -8 28 0 t28 0", 2, WHITE) + shore(760, 230) + skiff(790, 250) + cabin(900, 232, 100, CEDAR, ROOF, true) + fir(1024, 231, 1.4) + fir(1052, 232, 1) + cabin(1076, 233, 78, "#7f9a92", ROOF) + arbutus(850, 233, 1.05) + fir(1180, 232, 1.5, FIR2) }),
  // off the grid: solar panels, rain barrel, rowboat
  "ruxton-island": () => ({ front: shore(720, 230) + cabin(870, 232, 112, CEDAR) + [0, 1, 2].map((i) => path(`M${1010 + i * 26} 226 L${1018 + i * 26} 202 H${1042 + i * 26} L${1034 + i * 26} 226Z`, "#3b5a78", `stroke="${WHITE}" stroke-width="1.5"`)).join("") + line("M1020 226 V234 M1072 226 V234", 2) + rect(988, 206, 16, 26, "#3f6f93") + arbutus(836, 233, 1.15) + fir(1122, 232, 1.2) + fir(1156, 232, 1.55, FIR2) + skiff(752, 250, "#c98a3a") + sail(610, 252, .8, false) }),
  // sailboats at anchor in Pirates Cove
  "de-courcy-island": () => ({ front: path("M520 258 C560 236 600 230 660 230 C700 230 730 244 748 258Z", ROCK, sw) + fir(580, 236, .9) + arbutus(640, 232, .85, 1) + fir(610, 233, 1.1, FIR2) + sail(800, 256, .95, false) + sail(884, 270, 1.15, false) + shore(960, 224) + skiff(966, 262, WHITE) + arbutus(1010, 227, 1.1) + fir(1064, 226, 1.3) + fir(1096, 226, 1, FIR2) + cabin(1118, 227, 74, CEDAR2) }),
  // the floating pub and the golf carts people drive there
  "protection-island": () => ({ front: shore(930, 230) + rect(640, 246, 260, 10, CEDAR2, st) + rect(690, 200, 150, 46, "#7f9a92", st) + path("M680 200 L706 172 H824 L850 200Z", RED) + [704, 738, 772].map((x) => rect(x, 212, 24, 18, GLASS)).join("") + rect(810, 210, 18, 36, DOOR) + line("M644 246 V230 H690 M660 230 V246 M676 230 V246 M840 230 H896 V246 M856 230 V246 M876 230 V246") + `<path d="M650 230 L662 214 L674 230Z M852 230 L866 212 L880 230Z" fill="#c98a3a" ${sw}/>` + rect(898, 243, 60, 6, CEDAR2) + skiff(590, 268, WHITE) + `<g>${rect(986, 214, 50, 12, WHITE)}${line("M990 214 V192 M1030 214 V192", 2)}${rect(984, 188, 52, 5, CREAM)}${rect(1008, 204, 16, 10, DARK)}<circle cx="996" cy="229" r="6" fill="${DARK}"/><circle cx="1026" cy="229" r="6" fill="${DARK}"/></g>` + cabin(1060, 232, 92, CREAM) + fir(1174, 232, 1.4) }),
};
// home-type pages and everything else on a Gulf Islands site
const KINDS: Record<string, () => Scene> = {
  area: () => ({ ferry: true, front: shore(640, 230) + arbutus(706, 233, 1.15) + cabin(760, 232, 104, CEDAR, ROOF, true) + fir(888, 231, 1.4) + fir(916, 232, 1, FIR2) + cabin(944, 233, 88, CREAM, RED) + arbutus(1068, 232, 1, 1) + fir(1130, 231, 1.5) + fir(1168, 232, 1.1, FIR2) }),
  house: () => ({ front: shore(620, 230) + arbutus(676, 233, 1.05) + cabin(714, 232, 124, CEDAR, ROOF, true) + fir(862, 231, 1.3) + cabin(892, 233, 112, WHITE, ROOF) + arbutus(1042, 233, 1.1, 1) + cabin(1078, 232, 94, "#7f9a92", ROOF) + fir(1192, 232, 1.4) }),
  townhouse: () => ({ front: shore(640, 230) + arbutus(690, 233, 1.1) + [CEDAR, CREAM, "#7f9a92", CEDAR].map((f, i) => cabin(736 + i * 96, 232, 92, f, ROOF)).join("") + fir(1146, 231, 1.4) + fir(1178, 232, 1.1, FIR2) }),
  condo: () => ({ front: shore(640, 230) + arbutus(700, 233, 1.15) + rect(750, 158, 280, 74, CEDAR, st) + path("M738 158 L770 132 H1010 L1042 158Z", ROOF) + [0, 1, 2, 3].map((i) => rect(766 + i * 66, 168, 26, 20, GLASS) + rect(766 + i * 66, 204, 26, 28, GLASS) + rect(758 + i * 66, 190, 52, 5, CREAM) + line(`M${760 + i * 66} 190 V180 H${808 + i * 66} V190`, 1.2)).join("") + fir(1074, 231, 1.4) + fir(1106, 232, 1, FIR2) + fir(1160, 232, 1.5) }),
  mobile: () => ({ front: shore(620, 230) + arbutus(680, 233, 1.1) + [CREAM, "#7f9a92"].map((f, i) => rect(730 + i * 210, 184, 170, 44, f, st) + line(`M${724 + i * 210} 184 H${906 + i * 210}`, 5) + rect(746 + i * 210, 194, 30, 16, GLASS) + rect(792 + i * 210, 194, 30, 16, GLASS) + rect(850 + i * 210, 192, 20, 36, DOOR)).join("") + fir(920, 231, 1.1) + fir(1150, 231, 1.5) + fir(1182, 232, 1.1, FIR2) }),
  lot: () => ({ front: shore(620, 230) + arbutus(690, 233, 1.15) + [[790, 236], [1030, 236]].map(([x, y]) => line(`M${x} ${y} V${y - 50}`, 3, CEDAR2) + path(`M${x} ${y - 50} h28 l-8 9 l8 9 h-28z`, RED, sw)).join("") + `<path d="M790 238 H1030" fill="none" stroke="${WHITE}" stroke-width="2" stroke-dasharray="8 6"/>` + line("M912 234 V196", 3, CEDAR2) + rect(880, 168, 64, 32, WHITE) + `<text x="912" y="189" font-family="Georgia,serif" font-size="15" font-weight="700" fill="${DARK}" text-anchor="middle">LOT</text>` + fir(1084, 231, 1.2) + fir(1118, 232, 1.55, FIR2) + fir(1160, 232, 1.1) }),
  acreage: () => ({ front: shore(620, 230) + arbutus(676, 233, 1.05) + path("M860 232 V176 L884 146 L918 130 L952 146 L976 176 V232Z", RED) + rect(898, 192, 40, 40, WHITE) + line("M898 192 L938 232 M938 192 L898 232") + rect(908, 154, 20, 16, WHITE) + sheep(730, 240, 1) + sheep(784, 236, .9) + line("M986 214 H1130 M986 224 H1130 M992 208 V234 M1026 208 V234 M1060 208 V234 M1094 208 V234 M1126 208 V234", 2, CEDAR2) + sheep(1030, 246, 1) + fir(1150, 231, 1.4) + fir(1184, 232, 1.1, FIR2) }),
  waterfront: () => ({ front: shore(900, 228) + dock(720, 252, 200) + sail(690, 264, 1.1) + skiff(800, 268) + arbutus(940, 231, 1.1) + cabin(996, 230, 118, CEDAR, ROOF, true) + fir(1142, 229, 1.4) + fir(1176, 230, 1.1, FIR2) }),
  market: () => ({ ferry: true, front: KINDS.waterfront().front }),
};

function backdrop(seed: number, c: { sky: string; sun: string; far: string; mid: string; near: string; sea: string; sea2: string; wave: string; cloud: string; bird: string }, withFerry: boolean, edge = ""): string {
  let q = ((Math.abs(Math.round(seed)) % 1e9) * 2246822519 + 3266489917) >>> 0; const r = () => { q = (q * 1664525 + 1013904223) >>> 0; return (q >>> 8) / 16777216; };
  const id = "is" + (Math.abs(Math.round(seed)) % 99991) + c.sea.slice(1);
  const H0 = 212; // where the sea meets the far shore
  // one island: long and low, a soft hump or two, tree tops along the crest
  const isle = (x: number, w: number, h: number, f: string, y = H0, trees = 0) => {
    const a = 0.2 + r() * 0.2, b = 0.6 + r() * 0.2, h2 = h * (0.5 + r() * 0.4);
    const d = `M${r1(x)} ${y} C${r1(x + w * 0.07)} ${r1(y - h * 0.7)} ${r1(x + w * (a - 0.06))} ${r1(y - h)} ${r1(x + w * a)} ${r1(y - h)} C${r1(x + w * (a + 0.14))} ${r1(y - h)} ${r1(x + w * (b - 0.14))} ${r1(y - h2)} ${r1(x + w * b)} ${r1(y - h2)} C${r1(x + w * (b + 0.16))} ${r1(y - h2)} ${r1(x + w * 0.92)} ${r1(y - h * 0.3)} ${r1(x + w)} ${y}Z`;
    let t = ""; for (let i = 0; i < trees; i++) { const tx = x + w * (0.2 + r() * 0.55), ty = y - h2 * 0.45, s = 7 + r() * 9; t += `M${r1(tx)} ${r1(ty - h2 * 0.5 - s)} l${r1(s * 0.34)} ${r1(s + h2 * 0.4)} h${r1(-s * 0.68)}z m${r1(s * 0.6)} ${r1(s * 0.35)} l${r1(s * 0.3)} ${r1(s + h2 * 0.35)} h${r1(-s * 0.6)}z `; }
    return (t ? `<path d="${t}" fill="${f}"/>` : "") + `<path d="${d}" fill="${f}"${edge}/>`;
  };
  const sx = r() < 0.5 ? 240 + r() * 260 : 520 + r() * 160, sy = 62 + r() * 40, sr = 24 + r() * 12;
  const clouds = Array.from({ length: 8 }, (_, i) => { const x = Math.round(-3200 + i * 520 + r() * 300), y = Math.round(36 + r() * 46), w = Math.round(38 + r() * 34); return `<g fill="${c.cloud}" opacity=".75"><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${Math.round(w * 0.24)}"/><ellipse cx="${x - Math.round(w * 0.3)}" cy="${y - 6}" rx="${Math.round(w * 0.5)}" ry="${Math.round(w * 0.26)}"/></g>`; }).join("");
  const gulls = (cx: number, cy: number, n: number) => Array.from({ length: n }, (_, i) => { const x = Math.round(cx + i * 24 + r() * 12), y = Math.round(cy + (i % 2 ? 9 : -5) + r() * 6); return `<path d="M${x - 8} ${y - 3} Q${x - 4} ${y - 8} ${x} ${y} Q${x + 4} ${y - 8} ${x + 8} ${y - 3}" fill="none" stroke="${c.bird}" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>`; }).join("");
  let far = ""; for (let x = -3300; x < 1100; x += 380 + r() * 240) far += isle(x, 520 + r() * 360, 38 + r() * 40, c.far);
  let mid = ""; for (let x = -3100; x < 900; x += 560 + r() * 360) mid += isle(x, 300 + r() * 260, 24 + r() * 22, c.mid, H0 + 4, 5);
  let near = ""; for (let x = -2900; x < 300; x += 900 + r() * 420) near += isle(x, 200 + r() * 160, 22 + r() * 16, c.near, H0 + 14, 6);
  const waves = Array.from({ length: 34 }, () => { const x = Math.round(-3000 + r() * 4000), y = Math.round(H0 + 20 + r() * 62), w = Math.round(24 + r() * 60); return `M${x} ${y}h${w}`; }).join("");
  const at = (a: number, b: number) => Math.round(a + r() * b); const boats = sail(at(-1500, 420), 232, .42) + sail(at(-900, 480), 236, .5) + sail(at(-2300, 500), 234, .45) + (withFerry ? ferry(-60 + Math.round(r() * 120), 238, .92) : sail(at(60, 330), 240, .55));
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sea}"/><stop offset="1" stop-color="${c.sea2}"/></linearGradient></defs><rect x="-9000" y="-300" width="10600" height="600" fill="${c.sky}"/><circle cx="${r1(sx)}" cy="${r1(sy)}" r="${r1(sr * 1.9)}" fill="${c.sun}" opacity=".28"/><circle cx="${r1(sx)}" cy="${r1(sy)}" r="${r1(sr)}" fill="${c.sun}"/>` +
    `<!--lmb-->${clouds}${gulls(-900, 74, 5)}${gulls(330, 104, 4)}${far}${mid}<rect x="-9000" y="${H0}" width="10600" height="${300 - H0}" fill="url(#${id})"/>${near}<path d="${waves}" fill="none" stroke="${c.wave}" stroke-width="2" stroke-linecap="round" opacity=".55"/><!--boats-->${boats}<!--/boats-->`;
}

const recolour = (svg: string, f: (c: string, attr: "fill" | "stroke") => string) => svg.replace(/\b(fill|stroke)="(#[0-9a-fA-F]{3,6})"/g, (_, a, c) => `${a}="${f(c, a)}"`);
const thin = (svg: string, k: number) => svg.replace(/stroke-width="([\d.]+)"/g, (_, w) => `stroke-width="${r1(Number(w) * k)}"`);

export function islandBanner(style: string, kind: string, seed: number, accent: string, slug = ""): { svg: string; bg: string } {
  const P = palette(accent || "#2f6f73"), key = norm(slug);
  const pick = SCENES[key] || SCENES[key + "-island"] || KINDS[key ? "area" : kind] || KINDS.area;
  const sc = pick();
  const s0 = seed + [...(key || kind)].reduce((t, ch) => (t * 31 + ch.charCodeAt(0)) >>> 0, 7) % 9973;
  let c = { sky: P.sky, sun: mix(P.sun, "#f3d58a", 0.6), far: mix(mix(P.ridges[0], "#c3d6d6", 0.6), P.sky, 0.35), mid: mix(P.ridges[1], "#9dbcc0", 0.6), near: mix(P.ridges[2], "#6f9a94", 0.6), sea: mix("#5f97bd", P.ridges[2], 0.1), sea2: mix("#b3cedd", P.sky, 0.25), wave: "#ffffff", cloud: "#ffffff", bird: P.pen };
  let paint = (g: string) => recolour(g, (x, a) => (a === "stroke" ? mix(x, P.pen, x === INK ? 0.7 : 0.1) : mix(x, P.wallB, 0.06))), wrap = (g: string) => g, edge = "", defs = "";
  if (style === "linework") {
    const PAPER = "#f6f1e6", pen = P.pen;
    c = { ...c, sky: PAPER, sun: mix(P.sun, PAPER, 0.45), far: mix(P.washA, PAPER, 0.3), mid: mix(P.washB, PAPER, 0.35), near: P.washB, sea: mix("#8fb6cc", PAPER, 0.45), sea2: mix("#8fb6cc", PAPER, 0.7), wave: pen, cloud: "#ffffff", bird: pen };
    edge = ` stroke="${pen}" stroke-width="1"`;
    paint = (g) => thin(recolour(g, (x, a) => (a === "stroke" ? (x === ARB ? mix(x, PAPER, 0.15) : pen) : mix(x, PAPER, lum(x) > 0.8 ? 0.2 : 0.5))), 0.65);
  } else if (style === "paper") {
    const fid = "isp" + Math.round(P.h);
    defs = `<defs><filter id="${fid}" x="-3100" y="-60" width="4700" height="420" filterUnits="userSpaceOnUse"><feDropShadow dx="0" dy="-1.6" stdDeviation=".9" flood-color="#2b2118" flood-opacity=".34"/></filter></defs>`;
    edge = ` filter="url(#${fid})"`; wrap = (g) => `<g filter="url(#${fid})">${g}</g>`;
    paint = (g) => recolour(g, (x, a) => (a === "stroke" ? mix(x, P.ridges[4], 0.2) : mix(x, P.wallB, 0.14))).replace(new RegExp(`stroke="${mix(INK, P.ridges[4], 0.2)}" stroke-width="(?:1|1\\.5|2)"(?=[^>]*/>)`, "g"), (m: string, ..._r: any[]) => m.replace(/stroke-width="[\d.]+"/, 'stroke-width=".4"'));
  } else if (style === "isometric") {
    paint = (g) => thin(recolour(g, (x, a) => (a === "stroke" ? mix(x, "#1b1712", 0.15) : mix(x, P.wallB, 0.1))), 0.6);
  } else if (style === "riso") {
    const { A1, B1 } = risoInks(accent), PAPER = "#f4efe3";
    const A = (t: number) => mix(A1, PAPER, t);
    c = { sky: PAPER, sun: mix(B1, PAPER, 0.1), far: A(0.75), mid: A(0.55), near: A(0.3), sea: A(0.4), sea2: A(0.65), wave: PAPER, cloud: "#fbf8f0", bird: A1 };
    paint = (g) => recolour(g, (x, a) => { if (a === "stroke") return x === ARB ? B1 : x === WHITE ? PAPER : A1; if (x === GRASS || x === LEAF) return A(0.4); if (x === ROCK) return A(0.78); if (x === ROCK2) return A(0.6); if (x === FIR || x === FIR2) return x === FIR ? A(0.08) : A(0.3); const l = lum(x); return l < 0.4 ? A1 : l < 0.62 ? B1 : l < 0.78 ? mix(B1, PAPER, 0.45) : PAPER; });
  }
  const back = backdrop(s0, c, !!sc.ferry, edge).replace(/<!--boats-->([\s\S]*?)<!--\/boats-->/, (_, g) => paint(g));
  const svg = `<svg viewBox="0 0 1200 300" preserveAspectRatio="xMaxYMax slice" overflow="visible" style="overflow:visible" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${defs}${back}<!--lmf--><g class="island-own">${wrap(paint(sc.front))}</g></svg>`;
  return { svg, bg: c.sky };
}
