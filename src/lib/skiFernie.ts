// ski-fernie-v1: live Fernie Alpine Resort conditions for the /fernie/ski-conditions page.
// The resort has no public API. Its snow report page fills itself from https://skifernie.com/refresh/refresh.php,
// a script that sets each panel's HTML by element id. We read that one file and pull out the values.
// Cached 2 minutes per server instance (at most ~30 requests an hour to the resort); the CDN shares that across visitors.

const FEED_URL = "https://skifernie.com/refresh/refresh.php";
export const SKI_SOURCE_URL = "https://skifernie.com/conditions/snow-report/";

export type SkiLift = { name: string; status: string; state: "open" | "closed" | "hold" };
export type SkiRun = { name: string; state: "open" | "closed" | "standby" };
export type SkiBowl = { name: string; runs: SkiRun[] };
export type SkiGroomed = { name: string; area: string; level: "green" | "blue" | "black" | ""; am: boolean; pm: boolean };
export type SkiReport = {
  ok: boolean;
  fetchedAt: string;
  updated: { report: string; snow: string; lifts: string; terrain: string; grooming: string };
  snow: { overnight: string; last24: string; last48: string; last7: string; base: string; season: string };
  runsOpen: string;
  runsGroomed: string;
  runOfTheDay: string;
  railPark: string;
  xCountry: string;
  surfaceUpper: string;
  surfaceLower: string;
  tempUpper: { high: string; low: string };
  tempLower: { high: string; low: string };
  comments: string[];
  lifts: SkiLift[];
  liftsOpen: number;
  bowls: SkiBowl[];
  terrainOpen: number;
  terrainTotal: number;
  groomed: SkiGroomed[];
};

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "-", mdash: " - ", hellip: "...", deg: " deg", eacute: "e", egrave: "e", agrave: "a", ccedil: "c" };
const decode = (s: string) =>
  String(s || "")
    .replace(/&#(\d+);?/g, (_, n) => String.fromCharCode(Number(n))) // the resort sometimes drops the ";" (Linda&#39s)
    .replace(/&#x([0-9a-f]+);?/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
// ascii-v1: plain ASCII out (curly quotes, dashes, accents flattened) so nothing can turn into mojibake
const ascii = (s: string) =>
  s.replace(/[\u2018\u2019\u201a\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\u00b0/g, " deg").replace(/\u00a0/g, " ")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e\n]/g, "");
const clean = (s: string) => ascii(decode(String(s || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))).replace(/\s+/g, " ").trim();
const title = (s: string) => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bT-bar\b/g, "T-Bar");
const unjs = (s: string) => s.replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c));

const BOWLS: [string, string][] = [["snowReportCedarBowl", "Cedar Bowl"], ["snowReportLizardBowl", "Lizard Bowl"], ["snowReportCurrieBowl", "Currie Bowl"], ["snowReportPolarPeak", "Polar Peak"], ["snowReportTimberBowl", "Timber Bowl"], ["snowReportSiberiaBowl", "Siberia Bowl"], ["snowReportLowerMountain", "Lower Mountain"]];
const GROOM: [string, string][] = [["lizard", "Lizard Bowl"], ["cedar", "Cedar Bowl"], ["currie", "Currie Bowl"], ["timber", "Timber Bowl"], ["siberia", "Siberia Bowl"], ["lowermountain", "Lower Mountain"]];
const LIFT_IDS = ["snowReportTimberExpressStatus", "snowReportWhitePassStatus", "snowReportElkQuadStatus", "snowReportGreatBearStatus", "snowReportPolarPeakStatus", "snowReportDeerTripleStatus", "snowReportBoomerangStatus", "snowReportHaulbackStatus", "snowReportMightyMooseStatus", "snowReportMiniMooseStatus"];

export function parseSkiFernie(feed: string): SkiReport {
  const v: Record<string, string> = {};
  for (const m of String(feed || "").matchAll(/getElementById\('([^']+)'\)\.innerHTML\s*=\s*"((?:[^"\\]|\\.)*)"/g)) if (!(m[1] in v)) v[m[1]] = unjs(m[2]);
  const t = (id: string) => clean(v[id] || "");
  const stamp = (id: string) => t(id).replace(/^last grooming update:\s*/i, "");

  // lifts: "WHITE PASS QUAD: <span>OPEN</span>" - known ids first (in resort order), then any new *Status ids they add
  const liftIds = [...LIFT_IDS.filter((id) => id in v), ...Object.keys(v).filter((id) => /^snowReport.+Status$/.test(id) && !LIFT_IDS.includes(id) && !/RailParks|CrossCountry/.test(id))];
  const lifts: SkiLift[] = [];
  for (const id of liftIds) {
    const m = clean(v[id]).match(/^(.*?):\s*(.*)$/);
    if (!m) continue;
    const status = m[2].trim().toUpperCase();
    const state = /^OPEN/.test(status) ? "open" : /HOLD|DELAY|STANDBY|STAND BY|WIND/.test(status) ? "hold" : "closed";
    lifts.push({ name: title(m[1]), status: title(status), state });
  }

  // terrain by bowl
  const bowls: SkiBowl[] = [];
  for (const [id, name] of BOWLS) {
    if (!(id in v)) continue;
    const runs: SkiRun[] = [];
    for (const m of v[id].matchAll(/btn-rcr-(red|green|yellow)'?"?>[^<]*<\/div><\/td><td[^>]*>([\s\S]*?)<\/td>/g)) {
      runs.push({ name: title(clean(m[2])), state: m[1] === "green" ? "open" : m[1] === "yellow" ? "standby" : "closed" });
    }
    bowls.push({ name, runs });
  }
  const allRuns = bowls.flatMap((b) => b.runs);

  // grooming: rows with a check in the AM or PM column
  const groomed: SkiGroomed[] = [];
  for (const [key, area] of GROOM) {
    const html = v[key + "-element-fernie"] || "";
    for (const r of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      const row = r[1];
      const name = clean((row.match(/run-name'>([\s\S]*?)<\/span>/) || [])[1] || "");
      if (!name) continue;
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
      const am = /glyphicon-ok/.test(cells[3] || "");
      const pm = /glyphicon-ok/.test(cells[4] || "");
      if (!am && !pm) continue;
      const level = /green-circle/.test(row) ? "green" : /blue-square/.test(row) ? "blue" : /black-diamond/.test(row) ? "black" : "";
      groomed.push({ name, area, level, am, pm });
    }
  }

  const comments = [...(v.SnowreportComments || "").matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => clean(m[1])).filter(Boolean);
  const surface = (id: string) => clean((v[id] || "").replace(/<span[\s\S]*$/, ""));

  return {
    ok: lifts.length > 0 || bowls.length > 0 || !!t("snowReportNewSnowFall24"),
    fetchedAt: new Date().toISOString(),
    updated: {
      report: stamp("snowReportTH_SnowreportTodaySaveDate"),
      snow: stamp("snowReportTH_SnowreportRecentSnowSaveDate"),
      lifts: stamp("snowReportTH_SnowreportLiftsSaveDate"),
      terrain: stamp("snowReportTH_SnowreportBowlsSaveDate"),
      grooming: stamp("GroomReportSaveDate"),
    },
    snow: {
      overnight: t("snowReportNewSnowFallOvernight"),
      last24: t("snowReportNewSnowFall24"),
      last48: t("snowReportNewSnowFall48"),
      last7: t("snowReportNewSnowFall7days"),
      base: t("snowReportNewSnowFallPack"),
      season: t("snowReportNewSnowFallYTD"),
    },
    runsOpen: t("snowReportRunsOpen"),
    runsGroomed: t("snowReportRunsGroomed"),
    runOfTheDay: t("snowReportRunOfTheDay") || t("runOfTheDay"),
    railPark: t("snowReportRailParksStatusApp") || t("snowReportRailParksStatus"),
    xCountry: t("snowReportCrossCountryStatusApp") || t("snowReportCrossCountryStatus"),
    surfaceUpper: surface("snowReportUpperMtnConditions"),
    surfaceLower: surface("snowReportLowerMtnConditions"),
    tempUpper: { high: t("snowReportWeatherUpperMtnHigh"), low: t("snowReportWeatherUpperMtnLow") },
    tempLower: { high: t("snowReportWeatherLowerMtnHigh"), low: t("snowReportWeatherLowerMtnLow") },
    comments,
    lifts,
    liftsOpen: lifts.filter((l) => l.state === "open").length,
    bowls,
    terrainOpen: allRuns.filter((r) => r.state === "open").length,
    terrainTotal: allRuns.length,
    groomed,
  };
}

let memo: { exp: number; data: SkiReport } | null = null;

/** Live Fernie conditions, cached 2 minutes. If the resort is unreachable, returns the last good copy (or ok:false). */
export async function skiFernieReport(): Promise<SkiReport> {
  if (memo && memo.exp > Date.now()) return memo.data;
  try {
    const r = await fetch(FEED_URL, { headers: { "User-Agent": "bc.realestate Fernie conditions page (cached 2 min)", Accept: "text/html,*/*" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("ski feed " + r.status);
    const data = parseSkiFernie(await r.text());
    if (data.ok) memo = { exp: Date.now() + 2 * 60_000, data };
    return data.ok ? data : memo?.data || data;
  } catch {
    return memo?.data || parseSkiFernie("");
  }
}
