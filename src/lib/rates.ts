// Bank of Canada policy rate. Update after each announcement (bankofcanada.ca/rates). Used by CRM email ideas.
export const RATES = {
  policyRate: 2.5,           // %
  lastChange: "up",          // "up" | "down" | "hold"
  changePoints: 0.25,        // size of the last move, percentage points
  announcedOn: "2026-10-28",
  nextDecision: "2026-12-09",
  note: "It was the Bank's first increase since 2023.",
};
/* live-rates-v1: read the policy rate straight from the Bank of Canada (Valet API) so the rates email is always current.
   Falls back to RATES above if the Bank's site can't be reached. Cached for 6 hours per server instance. */
// Scheduled announcement dates (bankofcanada.ca). Add the next year's dates when the Bank publishes them (usually July).
export const BOC_DECISIONS = [
  "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-10", "2026-07-15", "2026-09-02", "2026-10-28", "2026-12-09",
  "2027-01-27", "2027-03-03", "2027-04-28", "2027-06-02", "2027-07-21", "2027-09-08", "2027-10-27", "2027-12-08",
];

let cache: { at: number; value: any } | null = null;
const monthYear = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-CA", { month: "long", year: "numeric" });

export async function getRates(): Promise<typeof RATES & { prime?: number; live?: boolean }> {
  if (cache && Date.now() - cache.at < 6 * 3600 * 1000) return cache.value;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch("https://www.bankofcanada.ca/valet/observations/V39079/json?start_date=2022-01-01", { signal: ctl.signal }).finally(() => clearTimeout(t));
    if (!r.ok) throw new Error("valet " + r.status);
    const j: any = await r.json();
    const obs = (j?.observations || []).map((o: any) => ({ d: String(o.d), v: Number(o?.V39079?.v) })).filter((o: any) => Number.isFinite(o.v)).sort((a: any, b: any) => a.d.localeCompare(b.d));
    if (!obs.length) throw new Error("no data");
    // every change: date it took effect, from, to
    const changes: { d: string; from: number; to: number }[] = [];
    for (let i = 1; i < obs.length; i++) if (obs[i].v !== obs[i - 1].v) changes.push({ d: obs[i].d, from: obs[i - 1].v, to: obs[i].v });
    const rate = obs[obs.length - 1].v;
    const today = new Date().toISOString().slice(0, 10);
    const lastDecision = [...BOC_DECISIONS].reverse().find((d) => d <= today) || RATES.announcedOn;
    const nextDecision = BOC_DECISIONS.find((d) => d > today) || "";
    const last = changes[changes.length - 1];
    // a change takes effect the day after the announcement; snap it to its decision date
    const changeDecision = last ? ([...BOC_DECISIONS].reverse().find((d) => d < last.d) || last.d) : "";
    let value: any;
    if (last && changeDecision >= lastDecision) {
      const dir = last.to > last.from ? "up" : "down";
      const prevSame = [...changes].slice(0, -1).reverse().find((c) => (c.to > c.from ? "up" : "down") === dir);
      const prevOther = [...changes].slice(0, -1).reverse().find((c) => (c.to > c.from ? "up" : "down") !== dir);
      let note = "";
      if (prevOther && (!prevSame || prevSame.d < prevOther.d)) note = `It was the Bank's first ${dir === "up" ? "increase" : "cut"} since ${prevSame ? monthYear(prevSame.d) : "before 2022"}.`;
      value = { policyRate: rate, lastChange: dir, changePoints: Math.round(Math.abs(last.to - last.from) * 100) / 100, announcedOn: changeDecision, nextDecision, note };
    } else {
      const since = last ? monthYear(last.d) : "";
      value = { policyRate: rate, lastChange: "hold", changePoints: 0, announcedOn: lastDecision, nextDecision, note: since ? `It has been at ${rate}% since ${since}.` : "" };
    }
    value.prime = Math.round((rate + 2.2) * 100) / 100; // major banks' prime has sat 2.20 points above the policy rate
    value.live = true;
    cache = { at: Date.now(), value };
    return value;
  } catch (e) {
    console.warn("live rates unavailable, using saved RATES:", (e as any)?.message || e);
    return { ...RATES };
  }
}
