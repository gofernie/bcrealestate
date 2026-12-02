// trend-pick-v1: server-side numbers for a range an agent selected on the market ticker chart.
// The browser only sends ticker + dates; every figure that ends up in an email, ad, video or page is computed here.
const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const okDate = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
export const okTicker = (s: unknown) => /^[A-Z0-9]{2,6}(\.[A-Z0-9]{2,8}){0,2}$/.test(String(s || ""));

export type TrendStats = {
  ticker: string; name: string; city: string;
  from: string; to: string; months: number; years: number;
  series: "sold" | "asking";
  start: number; end: number; change: number; pct: number; annualPct: number | null;
  sales: number;                       // confirmed sales inside the window
  ask: { start: number | null; end: number | null; pct: number | null };
  sold: { start: number | null; end: number | null; pct: number | null };
  points: { d: string; v: number }[];  // primary series inside the window, for charts
  asOf: string;                        // last complete month / day used
  note: string;
};

export async function trendStats(sb: any, ticker: string, from: string, to: string): Promise<TrendStats | { error: string }> {
  if (!okTicker(ticker)) return { error: "Bad ticker" };
  if (!okDate(from) || !okDate(to) || from >= to) return { error: "Bad range" };

  const { data: idx } = await sb.from("market_indexes").select("ticker, name, city, parent_ticker").eq("ticker", ticker).maybeSingle();
  if (!idx) return { error: "Unknown ticker" };
  let city = idx.city || "";
  if (!city && idx.parent_ticker) city = (await sb.from("market_indexes").select("city").eq("ticker", idx.parent_ticker).maybeSingle()).data?.city || "";

  const now = new Date();
  const thisMonth = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const prevMonth = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  const fromMonth = from.slice(0, 7) + "-01";

  const [{ data: months }, { data: ticks }] = await Promise.all([
    sb.from("market_months").select("month, sold_index, sold_count, thin").eq("ticker", ticker)
      .gte("month", fromMonth).lte("month", to).order("month"),
    sb.from("market_ticks").select("day, ask_index").eq("ticker", ticker)
      .gte("day", iso(new Date(Date.parse(from) - 10 * DAY))).lte("day", to).order("day"),
  ]);

  // Complete, non-thin months only. The preliminary month (sales still being reported) is left out.
  const S = (months || [])
    .map((r: any) => ({ d: String(r.month).slice(0, 10), v: Math.round(Number(r.sold_index)), k: Number(r.sold_count || 0), t: !!r.thin }))
    .filter((p: any) => p.d < thisMonth && p.d !== prevMonth && !p.t && p.v > 0);
  const A = (ticks || []).filter((t: any) => t.ask_index != null).map((t: any) => ({ d: String(t.day).slice(0, 10), v: Math.round(Number(t.ask_index)) }));

  const pct = (a: number | null, b: number | null) => (a && b ? (b / a - 1) * 100 : null);
  const soldStart = S[0]?.v ?? null, soldEnd = S[S.length - 1]?.v ?? null;
  const askFirst = A.find((p: any) => p.d >= from) || A[0];
  const askStart = askFirst?.v ?? null, askEnd = A[A.length - 1]?.v ?? null;

  const spanDays = (Date.parse(to) - Date.parse(from)) / DAY;
  const useSold = S.length >= 3 && (spanDays >= 180 || A.length < 2);
  const P = useSold ? S.map((p: any) => ({ d: p.d, v: p.v })) : A;
  if (P.length < 2) return { error: "Not enough data in that range" };

  const start = P[0].v, end = P[P.length - 1].v;
  const yrs = (Date.parse(P[P.length - 1].d) - Date.parse(P[0].d)) / (365.25 * DAY);
  const ann = yrs >= 1.5 ? (Math.pow(end / start, 1 / yrs) - 1) * 100 : null;
  const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

  return {
    ticker, name: idx.name || ticker, city,
    from: P[0].d, to: P[P.length - 1].d,
    months: Math.max(1, Math.round(yrs * 12)), years: Math.round(yrs * 10) / 10,
    series: useSold ? "sold" : "asking",
    start, end, change: end - start, pct: r1(pct(start, end))!, annualPct: r1(ann),
    sales: S.reduce((t: number, p: any) => t + p.k, 0),
    ask: { start: askStart, end: askEnd, pct: r1(pct(askStart, askEnd)) },
    sold: { start: soldStart, end: soldEnd, pct: r1(pct(soldStart, soldEnd)) },
    points: P.length > 400 ? P.filter((_: any, i: number) => i % Math.ceil(P.length / 400) === 0 || i === P.length - 1) : P,
    asOf: P[P.length - 1].d,
    note: useSold
      ? "Sold index: 3-month rolling, complete months only. Statistical estimate, not an appraisal."
      : "Asking index from active listings, updated nightly. Statistical estimate, not an appraisal.",
  };
}
