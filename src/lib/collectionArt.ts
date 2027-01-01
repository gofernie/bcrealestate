// card-art-v1: drawn scenes for the "Find your kind of home" cards, so the home page isn't a wall of photos.
// Each scene shows what the card is about (a garage, a yard, a suite...). The bottom third stays plain: the card's title sits there.
type Pal = { sky: [string, string]; hill: string; hill2: string; ground: string; ground2: string };
const DAY: Pal = { sky: ["#8fb9cf", "#e3ecea"], hill: "#9fb4bd", hill2: "#5e8070", ground: "#7d9a6b", ground2: "#688558" };
const DUSK: Pal = { sky: ["#6d8fa8", "#f0c39b"], hill: "#7c8ea0", hill2: "#4f6b62", ground: "#6f8662", ground2: "#5c7352" };
const MORN: Pal = { sky: ["#c9d9d3", "#f4e6cc"], hill: "#b3c1b9", hill2: "#7d9a83", ground: "#8fa877", ground2: "#789165" };
const EVE: Pal = { sky: ["#3f5873", "#d99a76"], hill: "#5a6c86", hill2: "#33504a", ground: "#4f6a52", ground2: "#435c48" };

const r = (x: number, y: number, w: number, h: number, f: string, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"${rx ? ` rx="${rx}"` : ""}/>`;
const p = (d: string, f: string) => `<path d="${d}" fill="${f}"/>`;
const e = (x: number, y: number, a: number, b: number, f: string) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}"/>`;
const win = (x: number, y: number, w: number, h: number, lit = true) => r(x, y, w, h, "#fbf7ee") + r(x + 3, y + 3, w - 6, h - 6, lit ? "#f3cd8c" : "#6f8c99") + r(x + w / 2 - 1.5, y + 3, 3, h - 6, "#fbf7ee");
const fir = (x: number, y: number, s: number, f = "#33543d") => r(x - 3 * s, y - 12 * s, 6 * s, 14 * s, "#5f4937") + p(`M${x} ${y - 92 * s}L${x + 24 * s} ${y - 44 * s}H${x - 24 * s}ZM${x} ${y - 68 * s}L${x + 30 * s} ${y - 10 * s}H${x - 30 * s}Z`, f);
const leafy = (x: number, y: number, s: number, f = "#4f7a4d") => r(x - 4 * s, y - 42 * s, 8 * s, 44 * s, "#6a4f3a") + e(x, y - 66 * s, 34 * s, 32 * s, f) + e(x - 20 * s, y - 50 * s, 22 * s, 20 * s, f) + e(x + 21 * s, y - 52 * s, 22 * s, 20 * s, f);
const person = (x: number, y: number, coat: string, s = 1) => p(`M${x - 9 * s} ${y}v${-20 * s}q0 ${-16 * s} ${9 * s} ${-16 * s}t${9 * s} ${16 * s}v${20 * s}z`, coat) + e(x, y - 43 * s, 7 * s, 7 * s, "#b97f5c") + r(x - 6 * s, y, 5 * s, 13 * s, "#2b3a42") + r(x + 1 * s, y, 5 * s, 13 * s, "#2b3a42");
const gable = (x: number, y: number, w: number, h: number, wall: string, roof: string, rise = 52) => r(x, y - h, w, h, wall) + p(`M${x - 14} ${y - h}L${x + w / 2} ${y - h - rise}L${x + w + 14} ${y - h}Z`, roof);
const door = (x: number, y: number, f: string) => r(x, y - 50, 27, 50, f) + e(x + 21, y - 24, 2.2, 2.2, "#f3e3bd");
const garage = (x: number, y: number, w: number) => r(x, y - 52, w, 52, "#f6f1e6") + [1, 2, 3].map((i) => r(x, y - 52 + i * 13, w, 1.5, "#cfc7b6")).join("") + [0, 1, 2, 3].map((i) => r(x + 5 + (i * (w - 8)) / 4, y - 48, (w - 8) / 4 - 4, 7, "#6f8c99")).join("");
const car = (x: number, y: number, f: string) => p(`M${x} ${y - 9}q0-13 14-14l10-15q2-3 7-3h28q5 0 8 4l11 14q15 1 15 14v6h-93z`, f) + p(`M${x + 28} ${y - 24}l7-11h12v11zM${x + 51} ${y - 24}v-11h9l8 11z`, "#dbe7ea") + e(x + 21, y - 2, 9, 9, "#23292b") + e(x + 73, y - 2, 9, 9, "#23292b") + e(x + 21, y - 2, 3.5, 3.5, "#b9c0c0") + e(x + 73, y - 2, 3.5, 3.5, "#b9c0c0");

const BASE = 262; // where buildings stand
const back = (c: Pal) => p("M0 190L90 142 170 172 280 118 372 168 470 132 600 180V290H0Z", c.hill) + p("M0 222C110 190 210 212 320 204 430 196 520 210 600 200V290H0Z", c.hill2);
const land = (c: Pal) => p(`M0 ${BASE - 8}C160 ${BASE - 18} 420 ${BASE - 16} 600 ${BASE - 8}V400H0Z`, c.ground) + p("M0 318C190 300 420 330 600 308V400H0Z", c.ground2);
const sun = (x: number, y: number) => e(x, y, 24, 24, "#fff0cf");
const cloud = (x: number, y: number) => e(x, y, 48, 9, "#fff") + e(x + 14, y - 8, 24, 11, "#fff");
const drive = (x: number, w: number) => p(`M${x} ${BASE}H${x + w}L${x + w + 60} 400H${x - 60}Z`, "#b9b4a8");
const fence = (x: number, n: number) => r(x - 4, BASE - 20, n * 17 + 4, 4, "#f4eee0") + r(x - 4, BASE - 8, n * 17 + 4, 4, "#f4eee0") + Array.from({ length: n }, (_, i) => p(`M${x + i * 17} ${BASE + 2}v-29l5-6 5 6v29z`, "#fbf7ee")).join("");

type Scene = { c: Pal; draw: (c: Pal) => string };
const SCENES: Record<string, Scene> = {
  starter: { c: MORN, draw: (c) => sun(470, 92) + back(c) + fir(84, 258, 1.1) + fir(132, 262, .8, "#456b4d") + land(c) + gable(214, BASE, 156, 84, "#e9dcc3", "#7b3f33") + r(320, 146, 18, 36, "#8b4b3d") + win(234, 196, 38, 32) + door(286, BASE, "#2f6f73") + win(326, 196, 30, 32) + p(`M284 ${BASE}h32l26 138h-96z`, "#cfc5b0") + person(440, 276, "#d08a35") + person(464, 276, "#3c6a5c") + r(498, 232, 5, 44, "#fbf7ee") + r(484, 236, 34, 22, "#b5533a") },
  yard: { c: DAY, draw: (c) => cloud(130, 74) + cloud(430, 56) + back(c) + land(c) + gable(40, BASE, 188, 96, "#dfe3dc", "#4d5f66") + win(62, 190, 46, 36) + win(160, 190, 46, 36) + door(120, BASE, "#b5533a") + fence(262, 20) + leafy(498, 268, 1.35) + p("M498 200h3v62h-3zM528 200h3v62h-3z", "#4c3a2c") + r(493, 260, 44, 6, "#b5533a") + person(372, 284, "#d08a35", .8) + p("M402 296q3-13 20-13h18l8-10 5 8-7 10v20h-6v-13h-24v13h-6v-14z", "#3d3430") + e(338, 300, 7, 7, "#f3cd8c") },
  garage: { c: DAY, draw: (c) => cloud(110, 66) + back(c) + fir(548, 260, 1.15) + land(c) + drive(300, 176) + gable(110, BASE, 176, 104, "#c9d3cf", "#3e5563", 60) + gable(286, BASE, 204, 74, "#b8c6c1", "#3e5563", 46) + win(132, 184, 44, 34) + win(220, 184, 44, 34) + door(186, BASE, "#d08a35") + garage(304, BASE, 78) + garage(394, BASE, 78) + car(322, 312, "#b5533a") },
  updated: { c: MORN, draw: (c) => cloud(420, 64) + back(c) + leafy(74, 262, 1.1, "#7d9a5b") + land(c) + r(150, 160, 190, 102, "#fbf7ee") + r(340, 124, 120, 138, "#31454d") + r(140, 152, 210, 9, "#22312d") + r(332, 116, 138, 9, "#22312d") + r(168, 180, 104, 54, "#22312d") + r(172, 184, 46, 46, "#f3cd8c") + r(222, 184, 46, 46, "#f3cd8c") + door(294, BASE, "#d08a35") + win(366, 144, 68, 34) + win(366, 200, 68, 38) + r(486, 176, 6, 86, "#8a6a4a") + r(520, 176, 6, 86, "#8a6a4a") + [0, 1, 2, 3, 4].map((i) => r(486, 186 + i * 17, 40, 4, "#8a6a4a")).join("") + p(`M288 ${BASE}h40l20 138h-90z`, "#d9d2c2") },
  upscale: { c: DUSK, draw: (c) => sun(112, 120) + back(c) + fir(66, 262, 1.2) + land(c) + gable(330, BASE, 190, 92, "#d8c7a6", "#50443b", 50) + gable(150, BASE, 210, 122, "#e9dcc3", "#50443b", 72) + win(176, 164, 46, 40) + win(288, 164, 46, 40) + p("M236 190v-30q20-26 40 0v30z", "#f3cd8c") + r(232, 200, 48, 62, "#50443b") + r(240, 208, 32, 54, "#7b3f33") + win(176, 216, 46, 34) + garage(356, BASE, 66) + garage(434, BASE, 66) + leafy(552, 264, .9) + p(`M236 ${BASE}h40l34 138H202z`, "#cbbfa8") },
  luxury: { c: EVE, draw: (c) => sun(486, 150) + p("M0 196L120 150 250 186 380 144 600 190V260H0Z", c.hill) + r(0, 212, 600, 90, "#6e86a0") + p("M420 224h120v4H420zM390 240h170v4H390zM440 256h110v4H440z", "#f1cfae") + p("M0 236C90 214 250 232 380 262L600 290V400H0Z", c.ground) + p("M0 320C190 304 420 330 600 312V400H0Z", c.ground2) + r(96, 128, 236, 9, "#22292b") + r(108, 137, 212, 60, "#f0e6d4") + r(118, 145, 192, 44, "#f6cf8b") + [156, 196, 236, 274].map((x) => r(x, 145, 4, 44, "#22292b")).join("") + r(70, 197, 318, 9, "#22292b") + r(84, 206, 286, 58, "#8a5b43") + r(190, 212, 168, 44, "#f6cf8b") + [230, 272, 314].map((x) => r(x, 212, 4, 44, "#22292b")).join("") + r(104, 214, 32, 50, "#3b2c25") + fir(40, 262, 1.25, "#263f35") + r(392, 276, 150, 16, "#8fd0d6", 5) },
  suite: { c: DAY, draw: (c) => cloud(470, 70) + back(c) + fir(70, 262, 1.05) + land(c) + gable(160, BASE, 270, 128, "#d9cdb4", "#3c6a5c", 62) + r(160, 196, 270, 5, "#b7a98d") + win(186, 148, 48, 34) + win(272, 148, 48, 34) + win(356, 148, 48, 34) + door(190, BASE, "#b5533a") + win(240, 212, 42, 30) + door(366, BASE, "#31617a") + win(306, 212, 42, 30) + r(360, 204, 40, 5, "#3c6a5c") + r(184, 204, 40, 5, "#3c6a5c") + p(`M188 ${BASE}h32l-6 138h-76z`, "#cfc5b0") + p(`M364 ${BASE}h32l40 138h-76z`, "#cfc5b0") + r(480, 222, 5, 44, "#5f4937") + r(468, 212, 30, 15, "#b5533a", 3) + r(468, 229, 30, 15, "#31617a", 3) },
  condo: { c: MORN, draw: (c) => cloud(110, 62) + r(0, 156, 88, 130, "#a9b7b4") + r(486, 140, 120, 146, "#b3beb6") + r(0, 256, 600, 144, "#b9b4a8") + r(0, 300, 600, 4, "#a39d8f") + r(130, 66, 206, 196, "#7b3f33") + r(122, 58, 222, 10, "#22312d") + [0, 1, 2].map((y) => [0, 1, 2].map((x) => win(148 + x * 62, 84 + y * 44, 46, 28, (x + y) % 3 !== 1)).join("")).join("") + r(130, 214, 206, 48, "#22312d") + r(142, 224, 76, 38, "#f3cd8c") + r(230, 224, 40, 38, "#3c6a5c") + r(282, 224, 44, 38, "#f3cd8c") + p("M136 214h88l6 14h-100z", "#e9e3d5") + p("M150 214h14l-1 14h-16zM178 214h14l1 14h-15zM206 214h14l4 14h-16z", "#b5533a") + r(336, 104, 132, 158, "#d9cdb4") + r(330, 98, 144, 8, "#50443b") + [0, 1, 2].map((y) => win(352, 118 + y * 46, 38, 28) + win(414, 118 + y * 46, 38, 28, y !== 1) + r(346, 148 + y * 46, 112, 4, "#50443b")).join("") + leafy(516, 276, .95) + person(270, 290, "#d08a35") + person(430, 292, "#31617a") },
  town: { c: DAY, draw: (c) => cloud(440, 52) + back(c) + land(c) + [["#b5533a", "#4d3a33"], ["#e9dcc3", "#4d5f66"], ["#5f8277", "#33423f"], ["#d9a760", "#50443b"]].map(([w, f], i) => gable(88 + i * 108, BASE, 104, 120, w, f, 42) + win(104 + i * 108, 160, 30, 30) + win(146 + i * 108, 160, 30, 30) + win(104 + i * 108, 212, 34, 30) + door(150 + i * 108, BASE, ["#22312d", "#b5533a", "#f0e6d4", "#31617a"][i])).join("") + r(0, 300, 600, 30, "#b9b4a8") },
  ocean: { c: DUSK, draw: (c) => sun(430, 134) + p("M0 182L110 142 230 172 350 128 600 176V220H0Z", c.hill) + r(0, 196, 600, 160, "#8fa9b3") + p("M360 210h150v5H360zM330 228h200v5H330zM390 246h130v5H390z", "#fbe3bd") + p("M330 262l60-4-8 16h-44zM360 256v-54l34 50z", "#fbf7ee") + p("M0 250C120 224 240 250 330 290 420 324 520 330 600 322V400H0Z", "#b59a78") + p("M0 318C140 306 300 336 420 348L600 352V400H0Z", "#8d7658") + gable(64, 258, 150, 76, "#f0e6d4", "#31617a", 46) + win(82, 196, 36, 32) + win(160, 196, 36, 32) + door(126, 258, "#b5533a") + fir(36, 268, 1.1) + fir(244, 276, .9, "#3f6450") },
  lake: { c: DAY, draw: (c) => cloud(430, 62) + p("M0 196L70 120 130 158 220 78 300 150 372 104 470 168 540 126 600 170V240H0Z", "#8fa6b4") + p("M220 78l-28 32 16-4 12 14 14-16 18 8zM372 104l-22 20 14-2 10 10 12-12 14 4z", "#f4f6f4") + p("M0 200C120 176 250 196 380 186 470 180 540 190 600 182V250H0Z", c.hill2)
    + r(0, 226, 600, 180, "#6ea3ad") + p("M150 226h150l-58 40h-30zM330 226h100l-38 28h-24z", "#8fbcc2") + r(70, 262, 120, 3, "#a9cdd0") + r(250, 284, 150, 3, "#a9cdd0") + r(40, 306, 90, 3, "#a9cdd0")
    + [12, 48, 84].map((x, i) => fir(x, 238 + i * 2, .9 + (i % 2) * .25, i % 2 ? "#456b4d" : "#33543d")).join("") + p("M380 262C450 236 530 236 600 240V400H330Q350 300 380 262Z", c.ground) + fir(576, 252, 1.35) + fir(404, 262, .9, "#456b4d")
    + gable(440, 262, 104, 52, "#8a5b43", "#3c4a42", 50) + [222, 234, 246].map((y) => r(440, y, 104, 1.5, "#6d4432")).join("") + win(452, 222, 28, 24) + door(504, 262, "#d9a760") + r(526, 160, 14, 34, "#8c8880")
    + p("M214 296h190v9H214z", "#8a6a4a") + [226, 276, 326].map((x) => r(x, 305, 6, 22, "#6a4f3a")).join("") + p("M92 300q50 22 112 0-6 22-26 24h-60q-20-2-26-24z", "#b5533a") + p("M128 306h40v3h-40z", "#f0e6d4") },
  view: { c: DUSK, draw: () => sun(300, 138) + p("M0 196L60 168 130 186 196 160 250 196ZM372 196L430 160 500 184 560 158 600 176V196Z", "#8495a6") + r(0, 192, 600, 120, "#7f9fb0") + p("M252 204h96v4h-96zM232 218h136v4H232zM258 234h84v4h-84zM220 252h160v4H220z", "#fbe3bd")
    + p("M40 222q40-22 96 0zM440 232q50-26 116 0z", "#4f6b62") + p("M182 232l28-3-4 8h-20zM196 229v-26l16 23z", "#fbf7ee")
    + p("M0 262C40 246 70 250 104 292H0ZM600 250C556 244 520 256 486 292H600Z", "#3f6450") + fir(34, 292, 1.5) + fir(566, 292, 1.7, "#33543d")
    + r(0, 318, 600, 90, "#a57c57") + [334, 350, 366, 382].map((y) => r(0, y, 600, 2, "#8a6546")).join("") + r(0, 246, 600, 7, "#50443b") + r(0, 312, 600, 7, "#50443b") + Array.from({ length: 26 }, (_, i) => r(10 + i * 23, 253, 3, 60, "#50443b")).join("") + [0, 198, 396, 592].map((x) => r(x, 240, 9, 80, "#50443b")).join("")
    + [[170, 1], [430, -1]].map(([x, d]) => `<g transform="translate(${x} 0) scale(${d} 1)">` + p("M0 348l-20-66h12l20 54h46v12z", "#b5533a") + p("M-4 316h56v7H-4z", "#8f3f2b") + r(4, 348, 5, 16, "#7b3324") + r(50, 323, 5, 41, "#7b3324") + `</g>`).join("") + r(276, 330, 48, 5, "#fbf7ee") + r(297, 335, 6, 28, "#d9cdb4") + r(290, 318, 9, 12, "#31617a") + r(304, 318, 9, 12, "#31617a") },
  acreage: { c: DAY, draw: (c) => cloud(150, 60) + cloud(470, 84) + back(c) + land(c) + [0, 1, 2, 3, 4].map((i) => fir(330 + i * 54, 240, .62 + (i % 2) * .16, i % 2 ? "#33543d" : "#456b4d")).join("") + gable(104, BASE, 120, 72, "#e9dcc3", "#4d5f66", 42) + win(118, 202, 32, 28) + door(172, BASE, "#2f6f73") + r(268, 178, 112, 84, "#9c4436") + p("M256 180l20-38h96l20 38z", "#5c2f29") + r(306, 210, 36, 52, "#f0e6d4") + p("M306 210l36 52M342 210l-36 52", "#9c4436").replace('fill="#9c4436"', 'stroke="#9c4436" stroke-width="4"') + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => r(20 + i * 80, 274, 7, 34, "#f4eee0")).join("") + r(0, 280, 600, 5, "#f4eee0") + r(0, 294, 600, 5, "#f4eee0") + p("M452 270q2-22 30-22h26l14-22 9 7-6 12 2 22-5 2v28h-7v-24h-40v24h-7v-24q-12-3-16-3z", "#5f4030") },
  mobile: { c: MORN, draw: (c) => sun(112, 90) + back(c) + fir(520, 262, 1.2) + fir(562, 264, .9, "#456b4d") + land(c) + r(120, 178, 330, 68, "#e9e3d5") + r(110, 168, 350, 12, "#4d5f66") + r(120, 212, 330, 8, "#5f8277") + r(126, 246, 318, 16, "#a39d8f") + win(144, 186, 48, 30) + win(214, 186, 40, 30) + r(276, 192, 28, 54, "#b5533a") + win(330, 186, 48, 30) + win(394, 186, 40, 30) + r(262, 246, 58, 7, "#8a6a4a") + r(268, 254, 46, 7, "#8a6a4a") + p("M256 190h70l10 12h-90z", "#5f8277") + [0, 1, 2, 3].map((i) => e(160 + i * 26, 268, 11, 8, i % 2 ? "#b5533a" : "#4f7a4d")).join("") },
  lot: { c: DAY, draw: (c) => sun(480, 84) + cloud(150, 70) + back(c) + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => fir(40 + i * 76, 246 + (i % 3) * 5, .8 + (i % 3) * .2, i % 2 ? "#33543d" : "#456b4d")).join("") + land(c) + p("M150 286L450 276 520 330 100 340Z", "#9db480") + [[150, 286], [450, 276], [520, 330], [100, 340]].map(([x, y]) => r(x - 3, y - 30, 6, 32, "#fbf7ee") + p(`M${x + 3} ${y - 30}l20 7-20 7z`, "#d0562f")).join("") + person(300, 290, "#d08a35") },
  general: { c: DUSK, draw: (c) => sun(470, 122) + back(c) + fir(60, 262, 1.1) + land(c) + gable(112, BASE, 120, 78, "#b5533a", "#4d3a33", 44) + gable(252, BASE, 136, 96, "#e9dcc3", "#4d5f66", 52) + gable(408, BASE, 120, 72, "#5f8277", "#33423f", 44) + win(128, 202, 32, 28) + door(184, BASE, "#f0e6d4") + win(270, 186, 38, 32) + win(332, 186, 38, 32) + door(306, BASE, "#2f6f73") + win(426, 206, 32, 28) + door(482, BASE, "#d9a760") },
};

/** Pick the scene from the card's own words first, then the page's settings. */
export function cardScene(c: { title?: string; p?: any }): string {
  const t = `${c.title || ""} ${String(c.p?.slug || "").replace(/-/g, " ")}`.toLowerCase(), type = String(c.p?.property_type || "").toLowerCase(), from = Number(c.p?.price_min || 0);
  const say = (re: RegExp) => re.test(t);
  if (say(/(ocean|water|sea|lake|bay|harbour|inlet) ?views?\b/)) return "view";
  if (say(/\blakes?\b|lakefront|lakeside|\briver(front|side)?\b/)) return "lake";
  if (say(/ocean|waterfront|beach|seaside|marina/)) return "ocean";
  if (say(/acreage|farm|horse|rural|hobby|acres/)) return "acreage";
  if (say(/mobile|manufactured/) || type === "mobile") return "mobile";
  if (say(/suite|investment|income|rental|multi|duplex/)) return "suite";
  if (say(/first.?time|starter|affordable/)) return "starter";
  if (say(/garage|shop|parking|rv /)) return "garage";
  if (say(/yard|garden|family|fenced/) && !say(/updated|renovated/)) return "yard";
  if (say(/updated|renovated|new(er)? (build|home|construction)|modern|turnkey/)) return "updated";
  if (from >= 950000 || say(/1,000,000|1 ?mil|luxury|view/)) return "luxury";
  if (from >= 700000 || say(/800,000|900,000|executive/)) return "upscale";
  if (say(/townho/) || /town/.test(type)) return "town";
  if (say(/condo|apartment|downsiz|walkable|downtown|strata/) || /condo/.test(type)) return "condo";
  if (say(/\blots?\b|\bland\b/) || /^(land|lot)/.test(type)) return "lot";
  return "general";
}

/** One scene per card, with repeats told apart: the second "general" on a page becomes "general~1", drawn as a mirror image in other light. */
export function cardScenes(cards: { title?: string; p?: any }[]): string[] {
  const seen: Record<string, number> = {};
  return cards.map((c) => { const k = cardScene(c), n = seen[k] || 0; seen[k] = n + 1; return n ? `${k}~${n}` : k; });
}
/** The drawing, as an image address. */
export function cardArt(key: string): string {
  const [scene, n] = key.split("~"), v = Number(n) || 0, s = SCENES[scene] || SCENES.general;
  const light = [DAY, DUSK, MORN, EVE], c = v ? light[(light.indexOf(s.c) + v) % 4] : s.c;
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sky[0]}"/><stop offset=".65" stop-color="${c.sky[1]}"/></linearGradient></defs><rect width="600" height="400" fill="url(#s)"/><g transform="matrix(${v % 2 ? "-1 0 0 1 600 0" : "1 0 0 1 0 0"})">${s.draw(c)}</g></svg>`).replace(/'/g, "%27");
}
export const CARD_SCENES = Object.keys(SCENES);
