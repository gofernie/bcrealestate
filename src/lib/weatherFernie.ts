// weather-fernie-v1: Fernie weather for the ski page and the fernie.homes header chip.
// Source: Open-Meteo (free, no key). Two points: town (valley, ~1010 m) and the mountain (upper resort, ~1950 m).
// Cached 30 minutes per server instance; the CDN shares pages/API answers across visitors.

const URL =
  "https://api.open-meteo.com/v1/forecast?latitude=49.504,49.457&longitude=-115.063,-115.105&elevation=1010,1950" +
  "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,is_day" +
  "&hourly=snowfall&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_probability_max" +
  "&timezone=America%2FEdmonton&forecast_days=6&wind_speed_unit=kmh";

export type WxKind = "sun" | "partly" | "cloud" | "fog" | "rain" | "snow" | "storm";
export type WxNow = { temp: number; feels: number; code: number; label: string; kind: WxKind; wind: number; gust: number; day: boolean };
export type WxDay = { date: string; dow: string; code: number; label: string; kind: WxKind; hi: number; lo: number; snow: number; pop: number };
export type WxReport = {
  ok: boolean;
  fetchedAt: string;
  town: WxNow | null;
  mountain: WxNow | null;
  snowNext24: number; // cm on the mountain, next 24 hours
  snowNext12: number;
  snowBy9am: number; // forecast-powder-v1: cm on the mountain from now until 9am (next morning if it is past 9)
  days: WxDay[]; // mountain forecast, today first
  townDays: WxDay[];
};

function describe(code: number): { label: string; kind: WxKind } {
  if (code === 0) return { label: "Clear", kind: "sun" };
  if (code === 1) return { label: "Mostly clear", kind: "sun" };
  if (code === 2) return { label: "Partly cloudy", kind: "partly" };
  if (code === 3) return { label: "Cloudy", kind: "cloud" };
  if (code === 45 || code === 48) return { label: "Fog", kind: "fog" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", kind: "rain" };
  if (code === 61 || code === 80) return { label: "Light rain", kind: "rain" };
  if (code === 63 || code === 81) return { label: "Rain", kind: "rain" };
  if (code === 65 || code === 82) return { label: "Heavy rain", kind: "rain" };
  if (code === 66 || code === 67) return { label: "Freezing rain", kind: "rain" };
  if (code === 71 || code === 85) return { label: "Light snow", kind: "snow" };
  if (code === 73) return { label: "Snow", kind: "snow" };
  if (code === 75 || code === 86) return { label: "Heavy snow", kind: "snow" };
  if (code === 77) return { label: "Snow grains", kind: "snow" };
  if (code >= 95) return { label: "Thunderstorms", kind: "storm" };
  return { label: "Mixed", kind: "cloud" };
}

const r0 = (n: any) => (Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0);
const r1 = (n: any) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : 0);

function nowOf(p: any): WxNow | null {
  const c = p?.current;
  if (!c) return null;
  const d = describe(Number(c.weather_code));
  return { temp: r0(c.temperature_2m), feels: r0(c.apparent_temperature), code: Number(c.weather_code), ...d, wind: r0(c.wind_speed_10m), gust: r0(c.wind_gusts_10m), day: c.is_day === 1 };
}

function daysOf(p: any): WxDay[] {
  const d = p?.daily;
  if (!d?.time) return [];
  return d.time.map((t: string, i: number) => {
    const w = describe(Number(d.weather_code?.[i]));
    const dt = new Date(t + "T12:00:00");
    return {
      date: t,
      dow: i === 0 ? "Today" : dt.toLocaleDateString("en-CA", { weekday: "short", timeZone: "America/Edmonton" }),
      code: Number(d.weather_code?.[i]),
      ...w,
      hi: r0(d.temperature_2m_max?.[i]),
      lo: r0(d.temperature_2m_min?.[i]),
      snow: r1(d.snowfall_sum?.[i]),
      pop: r0(d.precipitation_probability_max?.[i]),
    };
  });
}

function snowAhead(p: any, hours: number): number {
  const h = p?.hourly;
  if (!h?.time || !h?.snowfall) return 0;
  const now = Date.now();
  let sum = 0;
  for (let i = 0; i < h.time.length; i++) {
    // Open-Meteo local times (no offset); Edmonton is UTC-7 / UTC-6
    const t = Date.parse(h.time[i] + ":00-07:00");
    if (t >= now - 3600e3 && t < now + hours * 3600e3) sum += Number(h.snowfall[i]) || 0;
  }
  return r1(sum);
}

function hoursTo9am(): number {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Edmonton", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const m = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Edmonton", minute: "2-digit" }).format(new Date()));
  const now = h + m / 60;
  return Math.max(1, now < 9 ? 9 - now : 24 - now + 9);
}

let cache: { at: number; data: WxReport } | null = null;

export async function weatherFernie(): Promise<WxReport> {
  if (cache && Date.now() - cache.at < 30 * 60 * 1000) return cache.data;
  const empty: WxReport = { ok: false, fetchedAt: new Date().toISOString(), town: null, mountain: null, snowNext24: 0, snowNext12: 0, snowBy9am: 0, days: [], townDays: [] };
  try {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), 4000);
    const res = await fetch(URL, { signal: ac.signal, headers: { "User-Agent": "fernie.homes weather" } });
    clearTimeout(to);
    if (!res.ok) throw new Error("open-meteo " + res.status);
    const j: any = await res.json();
    const [town, mtn] = Array.isArray(j) ? j : [j, j];
    const data: WxReport = {
      ok: true,
      fetchedAt: new Date().toISOString(),
      town: nowOf(town),
      mountain: nowOf(mtn),
      snowNext24: snowAhead(mtn, 24),
      snowNext12: snowAhead(mtn, 12),
      snowBy9am: snowAhead(mtn, hoursTo9am()),
      days: daysOf(mtn),
      townDays: daysOf(town),
    };
    cache = { at: Date.now(), data };
    return data;
  } catch (e) {
    console.error("weatherFernie failed", e);
    return cache?.data || empty; // keep the last good answer if Open-Meteo blips
  }
}
