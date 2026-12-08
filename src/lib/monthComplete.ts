// month-complete-v1: one rule, used everywhere, for whether last month's sales are in.
// Last month counts as complete once its reported sales reach 75% of a normal month
// (the lower of: same month a year earlier, and the average of the 3 months before it).
// After the 25th of the following month it counts as complete regardless (late deals are in by then).
// The current month never counts.
export const COMPLETE_SHARE = 0.75;
export const COMPLETE_BY_DAY = 25;

const monthKey = (d: Date, back = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
const label = (m: string) => new Intl.DateTimeFormat("en-CA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m.slice(0, 10)}T00:00:00Z`));

export type MonthRow = { month: string; sales: number };
export type MonthStatus = {
  prelim: boolean;          // last month is in the data but not complete yet
  lastMonth: string;        // YYYY-MM-01 of the month just ended
  lastSales: number | null; // sales reported so far for it
  expected: number | null;  // the "normal month" it is compared with
  throughMonth: string;     // the latest COMPLETE month the figures describe
  throughLabel: string;     // e.g. "October 2026"
  note: string;             // the one sentence every page shows
};

/** rows: monthly rows in any order (month = YYYY-MM-01 or a date string, sales = count). */
export function monthStatus(rows: MonthRow[], now = new Date()): MonthStatus {
  const sorted = [...rows].map((r) => ({ month: String(r.month).slice(0, 10), sales: Number(r.sales || 0) }))
    .filter((r) => r.month < monthKey(now)).sort((a, b) => a.month.localeCompare(b.month));
  const last = monthKey(now, 1);
  const row = sorted.find((r) => r.month === last) || null;
  const before = sorted.filter((r) => r.month < last).slice(-3);
  const yearAgo = sorted.find((r) => r.month === monthKey(new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)), 1));
  const avg3 = before.length === 3 ? before.reduce((t, r) => t + r.sales, 0) / 3 : null;
  const refs = [avg3, yearAgo?.sales ?? null].filter((v): v is number => v != null && v > 0);
  const expected = refs.length ? Math.min(...refs) : null;
  const late = now.getUTCDate() >= COMPLETE_BY_DAY;
  const prelim = !!row && !late && expected != null && row.sales < expected * COMPLETE_SHARE;
  const through = prelim ? (before.at(-1)?.month || last) : (row ? last : sorted.at(-1)?.month || last);
  const note = prelim
    ? `${label(last).split(" ")[0]} sales are still being reported (${row!.sales} so far), so figures run through ${label(through)}. A month is added once most of its sales are in, usually in the first weeks of the next month.`
    : `Figures run through ${label(through)}. Deals reported late can revise the latest month slightly.`;
  return { prelim, lastMonth: last, lastSales: row ? row.sales : null, expected: expected == null ? null : Math.round(expected), throughMonth: through, throughLabel: label(through), note };
}
