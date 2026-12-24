// ticker-perf-v2: market ticker data loading, shared by MarketTicker.astro and /api/market-ticker-data
// (so the big chart history is fetched separately instead of being inlined in the page HTML).
import { supabase } from "./supabase";
import { monthStatus } from "./monthComplete";

import { memo } from "./memo";
// ticker-memo-v1: the ticker's history only changes with the nightly market jobs, so keep each city's copy for 10 minutes per server
export function loadTickerData(city: string) {
  return memo("ticker-data:" + String(city || "").toLowerCase().trim(), 10 * 60 * 1000, () => loadTickerDataFresh(city));
}

async function loadTickerDataFresh(city: string) {
  const slug = String(city || "").toLowerCase().trim();
  const keys = Array.from(new Set([slug, slug.replace(/-/g, " ")]));
  const cityLabel = keys[keys.length - 1].replace(/\b\w/g, (ch) => ch.toUpperCase());
  const DAY = 86400000;
  const since = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);

  // ticker-parallel-v1: pages of 1,000 rows were fetched one after another (20+ round trips, ~3.5 s on Fernie).
  // Now 5 pages at a time, kept in order; stops at the first short or empty page.
  async function fetchAll(build: (a: number, b: number) => any) {
    const out: any[] = [];
    const BATCH = 5;
    for (let base = 0; ; base += 1000 * BATCH) {
      const pages = await Promise.all(Array.from({ length: BATCH }, (_, i) => build(base + i * 1000, base + i * 1000 + 999)));
      let done = false;
      for (const { data, error } of pages) {
        if (error) { console.error("MarketTicker query failed:", error); done = true; break; }
        if (!data?.length) { done = true; break; }
        out.push(...data);
        if (data.length < 1000) { done = true; break; }
      }
      if (done) break;
    }
    return out;
  }

  const { data: composites } = await supabase
    .from("market_indexes")
    .select("ticker, name, city, lat, lng, member_cities")
    .is("prop_type", null)
    .is("area_slug", null)
    .is("parent_ticker", null);

  const comp: any = (composites ?? []).find((c: any) => keys.includes(c.city)) ?? null;

  let indexes: any[] = [];
  let profile: any = null;
  let peers: any[] = [];
  let ticks: any[] = [];
  let months: any[] = [];

  if (comp) {
    const [{ data: kids }, { data: prof }] = await Promise.all([
      supabase.from("market_indexes")
        .select("ticker, name, prop_type, area_slug, sort_order, weight")
        .eq("parent_ticker", comp.ticker)
        .order("sort_order"),
      supabase.from("market_profiles").select("city, blurb, facts").in("city", keys).limit(1),
    ]);
    profile = prof?.[0] ?? null;
    indexes = [{ ...comp, prop_type: null, area_slug: null, sort_order: 0 }, ...(kids ?? [])]; if (Array.isArray(comp.member_cities) && comp.member_cities.length) indexes.push(...(composites ?? []).filter((x: any) => comp.member_cities.includes(x.city)).map((x: any) => ({ ...x, prop_type: null, area_slug: x.city, sort_order: 50 })));

    if (comp.lat != null) {
      const kx = Math.cos((comp.lat * Math.PI) / 180);
      peers = (composites ?? [])
        .filter((c: any) => c.ticker !== comp.ticker && c.lat != null)
        .map((c: any) => ({ ...c, dist: Math.hypot(c.lat - comp.lat, (c.lng - comp.lng) * kx) }))
        .sort((a: any, b: any) => a.dist - b.dist)
        .slice(0, 4);
    }

    const tickers = [...indexes.map((i) => i.ticker), ...peers.map((p) => p.ticker)];
    const own = indexes.map((i: any) => i.ticker);
    // ticker-parallel-v1: recent and older history load at the same time (older used to wait for recent)
    const [r0, r1, oldTicks, oldMonths] = await Promise.all([
      fetchAll((a, b) => supabase.from("market_ticks")
        .select("ticker, day, ask_index, actives, new_listings, price_cuts, median_dom, off_market_7d, backfilled")
        .in("ticker", tickers).gte("day", since(3800)).order("day").order("ticker").range(a, b)),
      fetchAll((a, b) => supabase.from("market_months")
        .select("ticker, month, sold_index, sold_count, sale_to_list, sold_dom, thin, method")
        .in("ticker", tickers).gte("month", since(3800)).order("month").order("ticker").range(a, b)),
      // ticker-allrange-v1: older history (before ~10 years) for this city's own tickers only, for the 20Y/All views
      fetchAll((a, b) => supabase.from("market_ticks")
        .select("ticker, day, ask_index, actives, new_listings, price_cuts, median_dom, off_market_7d, backfilled")
        .in("ticker", own).gte("day", since(16000)).lt("day", since(3800)).order("day").order("ticker").range(a, b)),
      fetchAll((a, b) => supabase.from("market_months")
        .select("ticker, month, sold_index, sold_count, sale_to_list, sold_dom, thin, method")
        .in("ticker", own).gte("month", since(16000)).lt("month", since(3800)).order("month").order("ticker").range(a, b)),
    ]);
    ticks = [...oldTicks, ...r0];
    months = [...oldMonths, ...r1];
  }

  const series: Record<string, any[]> = {};
  for (const t of ticks) {
    (series[t.ticker] ??= []).push({
      d: t.day,
      v: t.ask_index == null ? null : Math.round(Number(t.ask_index)),
      a: t.actives, n: t.new_listings, c: t.price_cuts,
      m: t.median_dom == null ? null : Math.round(Number(t.median_dom)),
      o: t.off_market_7d,
      b: !!t.backfilled,
    });
  }

  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  const thisMonth = ym(now);
  const prevMonth = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const sold: Record<string, any[]> = {};
  for (const r of months) {
    const d = String(r.month).slice(0, 10);
    if (d >= thisMonth || r.sold_index == null) continue;
    (sold[r.ticker] ??= []).push({
      d,
      v: Math.round(Number(r.sold_index)),
      k: r.sold_count,
      s: r.sale_to_list == null ? null : Number(r.sale_to_list),
      m: r.sold_dom,
      t: !!r.thin,
      p: false, /* set below by month-complete-v1 */ x: r.method === "median", /* cma-ticker-v4: matrix rows now use the same index formula as the feed */
    });
  }
  /* composite-coverage-v1: an all-types month built from only some property types (Fernie Oct 2026 = houses only) is not all types.
     Keep it only if the types with real (non-thin) data carry 70%+ of the usual weight. Matrix-export months are left alone. */
  if (comp && sold[comp.ticker]) {
    const typeKids = indexes.filter((i: any) => i.prop_type && !i.area_slug && Number(i.weight) > 0);
    const totalW = typeKids.reduce((a: number, i: any) => a + Number(i.weight), 0);
    const meth = new Map(months.filter((r: any) => r.ticker === comp.ticker).map((r: any) => [String(r.month).slice(0, 10), r.method]));
    const hasMatrix = [...meth.values()].includes("matrix"); // composite-coverage-v2: only where export history hands off to the feed (Fernie); Nelson/Tofino stay as they were
    if (totalW > 0 && hasMatrix) sold[comp.ticker] = sold[comp.ticker].filter((x: any) => meth.get(x.d) === "matrix" || typeKids.reduce((a: number, i: any) => a + ((sold[i.ticker] || []).some((y: any) => y.d === x.d && !y.t) ? Number(i.weight) : 0), 0) / totalW >= 0.7);
  }
  /* month-complete-v1: last month is preliminary until most of its sales are in (same rule as the market read and press room) */
  for (const [tk, arr] of Object.entries(sold) as [string, any[]][]) { const st = monthStatus(arr.filter((x: any) => !x.t).map((x: any) => ({ month: x.d, sales: Number(x.k || 0) }))); for (const x of arr as any[]) x.p = st.prelim && x.d === st.lastMonth; if (st.hidden) sold[tk] = arr.filter((x: any) => x.d !== st.lastMonth); /* show-from-15-v1 */ }

  return { slug, keys, cityLabel, DAY, since, fetchAll, composites, comp, indexes, profile, peers, ticks, months, series, sold, now, ym, thisMonth, prevMonth };
}

/** The slimmed {indexes, series, sold} the browser chart needs. */
export function tickerPayload(d: Awaited<ReturnType<typeof loadTickerData>>) {
  const { indexes, series, sold, DAY } = d;
  /* ticker-perf-v1: ship much less to the browser. Only the indexes the chart can show (peers are drawn server-side),
     daily points for the last ~400 days, one point a week before that, and the extra stat fields only on the latest point. */
  const slimSeries: Record<string, any[]> = {};
  {
    const cut = Date.now() - 400 * DAY;
    for (const i of indexes) {
      const arr = series[i.ticker] || [];
      const out: any[] = [];
      let lastWeek = "";
      arr.forEach((p: any, k: number) => {
        const isLast = k === arr.length - 1;
        const t = Date.parse(p.d);
        if (!isLast && t < cut) {
          const wk = String(Math.floor(t / (7 * DAY)));
          if (wk === lastWeek) { out[out.length - 1] = { d: p.d, v: p.v, a: p.a, ...(p.b ? { b: 1 } : {}) }; return; }
          lastWeek = wk;
          out.push({ d: p.d, v: p.v, a: p.a, ...(p.b ? { b: 1 } : {}) });
          return;
        }
        out.push(isLast ? p : { d: p.d, v: p.v, a: p.a, ...(p.b ? { b: 1 } : {}) });
      });
      slimSeries[i.ticker] = out;
    }
  }
  const slimSold: Record<string, any[]> = {};
  for (const i of indexes) if (sold[i.ticker]) slimSold[i.ticker] = sold[i.ticker];

  return { indexes, series: slimSeries, sold: slimSold };
}
