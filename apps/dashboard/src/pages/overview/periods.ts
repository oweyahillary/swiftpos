/**
 * periods.ts — the date windows the Overview can show. The cockpit is "today, live" by default, but the owner can look
 * back: yesterday, the last 7 or 30 days, this month, or any single day they pick. Pure date math (no React, no network)
 * so it is unit-testable; OverviewPage turns a Period into the `?from=&to=` the reports API already takes.
 *
 * Only `today` is LIVE (the realtime ticker + the green dot). Every other window is a settled total, refreshed on the
 * 60-second poll like the rest of the page. All dates are LOCAL calendar days (localDateStr), never UTC — see localDate.ts.
 */
import { localDateStr } from '../../lib/localDate';

export interface Period {
  key: string;     // stable id for the current selection (preset key, or `day:YYYY-MM-DD`)
  label: string;   // what the picker button shows: "Today", "Yesterday", "Last 7 days", "14 Dec 2026"
  from: string;    // YYYY-MM-DD, inclusive
  to: string;      // YYYY-MM-DD, inclusive
  live: boolean;   // true only for today → the live revenue ticker and the "live" dot
}

const DAY_MS = 86_400_000;

/** A local-midnight Date n days from `base` (DST-safe: steps by calendar date, not by milliseconds). */
function addDays(base: Date, n: number): Date {
  const x = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

/** Parse a YYYY-MM-DD into a local-midnight Date (never UTC — `new Date('2026-12-14')` would be UTC). */
function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** The preset windows, newest-relevant first. `now` is injectable for tests. */
export function presetPeriods(now: Date = new Date()): Period[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const td = localDateStr(today);
  const yd = localDateStr(addDays(today, -1));
  return [
    { key: 'today',     label: 'Today',        from: td,                                               to: td, live: true  },
    { key: 'yesterday', label: 'Yesterday',    from: yd,                                               to: yd, live: false },
    { key: 'last7',     label: 'Last 7 days',  from: localDateStr(addDays(today, -6)),                 to: td, live: false },
    { key: 'last30',    label: 'Last 30 days', from: localDateStr(addDays(today, -29)),                to: td, live: false },
    { key: 'month',     label: 'This month',   from: localDateStr(new Date(today.getFullYear(), today.getMonth(), 1)), to: td, live: false },
  ];
}

/** A single day the owner typed into the date input. Live only if that day is today. */
export function customDayPeriod(dateStr: string, now: Date = new Date()): Period {
  const label = parseDay(dateStr).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  return { key: `day:${dateStr}`, label, from: dateStr, to: dateStr, live: dateStr === localDateStr(now) };
}

/**
 * A custom inclusive range the owner picked with the From / To calendars. The two dates are order-normalised (From is
 * never after To), so it doesn't matter which they set first. Live only if the range is exactly today (from === to === today).
 */
export function customRangePeriod(fromStr: string, toStr: string, now: Date = new Date()): Period {
  const [a, b] = parseDay(fromStr).getTime() <= parseDay(toStr).getTime() ? [fromStr, toStr] : [toStr, fromStr];
  const dayLabel = (s: string) => parseDay(s).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  const label = a === b ? dayLabel(a) : `${dayLabel(a)} – ${dayLabel(b)}`;
  return { key: `range:${a}:${b}`, label, from: a, to: b, live: a === b && a === localDateStr(now) };
}

/** Number of inclusive calendar days in the window. */
export function periodDays(p: Period): number {
  return Math.round((parseDay(p.to).getTime() - parseDay(p.from).getTime()) / DAY_MS) + 1;
}

/** The equal-length window immediately before this one — the baseline the delta (▲/▼ %) compares against. */
export function comparisonRange(p: Period): { from: string; to: string } {
  const n = periodDays(p);
  const cTo = addDays(parseDay(p.from), -1);
  const cFrom = addDays(cTo, -(n - 1));
  return { from: localDateStr(cFrom), to: localDateStr(cTo) };
}

/** What the delta pill says it is comparing against: "vs yesterday" | "vs prev. day" | "vs prev. 7d". */
export function compareNote(p: Period): string {
  const n = periodDays(p);
  if (n === 1) return p.live ? 'vs yesterday' : 'vs prev. day';
  return `vs prev. ${n}d`;
}

/** A preset's word in the office's common words (words/office/common.ts) — a picked day or range shows its dates. */
export const PRESET_WORD = { today: 'today', yesterday: 'yesterday', last7: 'last7Days', last30: 'last30Days', month: 'thisMonth' } as const;

/** compareNote as a word of the Overview's list (words/office/daily/overview.ts): the key and its count. */
export function compareWord(p: Period): { key: 'vsYesterday' | 'vsPrevDay' | 'vsPrevDays'; count: number } {
  const n = periodDays(p);
  if (n === 1) return { key: p.live ? 'vsYesterday' : 'vsPrevDay', count: 1 };
  return { key: 'vsPrevDays', count: n };
}

/** The date locale for a screen language: the language's month and day names, Western digits (0–9) always. */
export function dateLocale(lang: string): string {
  return lang === 'ar' ? 'ar-u-nu-latn' : lang === 'sw' ? 'sw-KE' : 'en-KE';
}

/** The human date line under the money hero: a single day in full, or a range like "8 Dec – 14 Dec". */
export function periodDateLabel(p: Period, locale = 'en-KE'): string {
  if (p.from === p.to) {
    return parseDay(p.from).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  const from = parseDay(p.from), to = parseDay(p.to);
  const sameYear = from.getFullYear() === to.getFullYear();
  const dayMonth = (d: Date, withYear: boolean) =>
    d.toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  return `${dayMonth(from, !sameYear)} – ${dayMonth(to, !sameYear)}`;
}
