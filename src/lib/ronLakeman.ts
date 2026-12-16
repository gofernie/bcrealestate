// ron-lakeman-v1: Ron Lakeman's alpine forecast from the resort's site, shown in full on the ski page
// with his byline and a link back (permission given by Ron, Dec 15 2026). Cached 30 minutes per server instance.
const PAGE = "https://skifernie.com/conditions/alpine-weather/";
export const RON_SOURCE_URL = PAGE;

export type RonPart = { label: string; text: string };
export type RonForecast = { ok: boolean; issued: string; parts: RonPart[]; fetchedAt: string };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "–", mdash: "—", hellip: "…", deg: "°" };
const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const clean = (html: string) => decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
// "WEDNESDAY NIGHT" -> "Wednesday night"; keep short acronyms
const nice = (l: string) => l.toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/\b(fernie alpine resort)\b/i, "Fernie Alpine Resort").replace(/\bmdt\b|\bmst\b/gi, (m) => m.toUpperCase()).replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, (d) => d[0].toUpperCase() + d.slice(1));

let cache: { at: number; data: RonForecast } | null = null;

export async function ronLakemanForecast(): Promise<RonForecast> {
  if (cache && Date.now() - cache.at < 30 * 60 * 1000) return cache.data;
  const empty: RonForecast = { ok: false, issued: "", parts: [], fetchedAt: new Date().toISOString() };
  try {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), 6000);
    const res = await fetch(PAGE, { signal: ac.signal, headers: { "User-Agent": "fernie.homes ski page (with permission)" } });
    clearTimeout(to);
    if (!res.ok) throw new Error("alpine-weather " + res.status);
    const html = await res.text();
    const t = html.indexOf('id="tblalpineWeatherReport"');
    if (t < 0) throw new Error("report table not found");
    const body = html.slice(t, html.indexOf("</table>", t));
    const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => clean(m[1])).filter(Boolean);
    let issued = "";
    const parts: RonPart[] = [];
    for (const p of paras) {
      if (/^ron lakeman\.?$/i.test(p)) continue;
      // a heading is the bit before the first colon when it's short and mostly capitals ("FRIDAY and FRIDAY NIGHT", "... FORECAST (1615 metres)")
      const c = p.indexOf(":");
      const head = c > 0 ? p.slice(0, c).trim() : "";
      const letters = head.replace(/[^a-z]/gi, "");
      const caps = head.replace(/[^A-Z]/g, "");
      if (head && head.length <= 70 && letters.length >= 4 && caps.length / letters.length >= 0.6) {
        const text = p.slice(c + 1).trim();
        if (/^issued$/i.test(head)) { issued = text; continue; }
        parts.push({ label: nice(head), text });
      } else if (/^OUTLOOK$/i.test(p.replace(/:$/, ""))) {
        parts.push({ label: "Outlook", text: "" });
      } else {
        parts.push({ label: "", text: p });
      }
    }
    if (!parts.length) throw new Error("no forecast text");
    const data: RonForecast = { ok: true, issued, parts, fetchedAt: new Date().toISOString() };
    cache = { at: Date.now(), data };
    return data;
  } catch (e) {
    console.error("ronLakemanForecast failed", e);
    return cache?.data || empty;
  }
}
