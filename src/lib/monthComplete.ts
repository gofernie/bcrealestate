// month-complete-v1: one rule, used everywhere, for whether last month's sales are in.
// Last month counts as complete once its reported sales reach 75% of a normal month
// (the lower of: same month a year earlier, and the average of the 3 months before it).
// no-cutoff-v1: there is no automatic date; until it reaches 75% it stays marked as incomplete for the rest of the month.
// The current month never counts.
export const COMPLETE_SHARE = 0.75;
// show-from-15-v1: graphs start showing last month on the 15th; until it is complete it gets a hollow dot and a note.
export const SHOW_FROM_DAY = 15;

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
  hidden: boolean;          // before the 15th: last month is left off the graphs
  chartNote: string;        // shown under graphs while last month has a hollow dot
  note: string;             // the one sentence every page shows
};

/** rows: monthly rows in any order (month = YYYY-MM-01 or a date string, sales = count). */
export function monthStatus(rows: MonthRow[], at = new Date()): MonthStatus {
  const now = new Date(at.getTime() - 7 * 3600e3); // BC date, not UTC
  const sorted = [...rows].map((r) => ({ month: String(r.month).slice(0, 10), sales: Number(r.sales || 0) }))
    .filter((r) => r.month < monthKey(now)).sort((a, b) => a.month.localeCompare(b.month));
  const last = monthKey(now, 1);
  const row = sorted.find((r) => r.month === last) || null;
  const before = sorted.filter((r) => r.month < last).slice(-3);
  const yearAgo = sorted.find((r) => r.month === monthKey(new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)), 1));
  const avg3 = before.length === 3 ? before.reduce((t, r) => t + r.sales, 0) / 3 : null;
  const refs = [avg3, yearAgo?.sales ?? null].filter((v): v is number => v != null && v > 0);
  const expected = refs.length ? Math.min(...refs) : null;
  const hidden = now.getUTCDate() < SHOW_FROM_DAY;
  const prelim = !!row && (hidden || (expected != null && row.sales < expected * COMPLETE_SHARE));
  const name = label(last).split(" ")[0];
  const chartNote = prelim && !hidden ? `Hollow dot: ${name}. Not all of its sales may be in yet (${row!.sales} so far).` : "";
  const through = prelim ? (before.at(-1)?.month || last) : (row ? last : sorted.at(-1)?.month || last);
  const note = prelim
    ? hidden
      ? `Figures run through ${label(through)}. ${name} is added on the 15th, once most of its sales are in.`
      : `Not all ${name} sales may be in yet (${row!.sales} so far), so averages run through ${label(through)}.`
    : `Figures run through ${label(through)}. Deals reported late can revise the latest month slightly.`;
  return { prelim, lastMonth: last, lastSales: row ? row.sales : null, expected: expected == null ? null : Math.round(expected), throughMonth: through, throughLabel: label(through), hidden, chartNote, note };
}
