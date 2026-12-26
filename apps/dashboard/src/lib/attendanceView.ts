/**
 * attendanceView.ts — A599 (Attendance, premium): the Attendance page's pure helpers — who sees the menu item, the period
 * presets, the colours (cards, the hours heat ramp, light and dark), the week and month layouts, the hours in words and
 * the Excel sheets. No React and no browser here, so tests/attendance-a599.test.mjs bundles and runs it directly.
 *
 * Colours: the cards and the heat ramp are DATA colours (not actions), a pleasant default palette checked on the
 * dashboard's cards in both modes; the single-series accent (the week's bars, the ranked bars) takes the shop's brand
 * colour when it has one (A597 brandChartAccent — passed in by the page), else the default teal.
 */
import { reportPresets, activePreset, type PeriodPreset } from './reportPeriods';
import type { ReportSheet } from './reportDownload';
import { inEnglish, type Say, type WordOf } from '@zaptill/core/words/define';
import { PEOPLE_ATTENDANCE_WORDS } from '@zaptill/core/words/office/people/attendance';

/** The Attendance words (core/words/office/people/attendance.ts) — the screen passes its own (useWords), in its language;
 *  left out, the English (the Excel export and the tests read that). */
export type AttendanceSay = Say<(typeof PEOPLE_ATTENDANCE_WORDS)['en']>;
const ENGLISH: AttendanceSay = inEnglish(PEOPLE_ATTENDANCE_WORDS);

/** The menu item: the 'attendance' flag on (ZapTill's, the admin portal), and the owner, a partner or attendance.view. */
export function showAttendanceNav(o: { flagOn: boolean; isOwner: boolean; isPartner: boolean; can: (k: string) => boolean }): boolean {
  return o.flagOn === true && (o.isOwner || o.isPartner || o.can('attendance.view'));
}

/** This week · Last week · This month · Last month (Monday → Sunday weeks, the browser's local day). */
export const ATTENDANCE_PRESET_LABELS = ['This week', 'Last week', 'This month', 'Last month'] as const;
export function attendancePresets(now: Date = new Date()): PeriodPreset[] {
  const all = reportPresets(now);
  return ATTENDANCE_PRESET_LABELS.map((l) => all.find((p) => p.label === l)!).filter(Boolean);
}
export { activePreset };

export type Mode = 'light' | 'dark';
export interface AttendancePalette {
  /** the five summary cards: hours, days, average, missed punch-outs, corrections */
  cards: { hours: string; days: string; avg: string; missed: string; corrections: string };
  accent: string;
  /** from a short day to a long one (5 steps); `off` = no hours (a day off) */
  ramp: string[];
  off: string;
  missing: string;
  /** A616: a late arrival (the bar under a grid cell, the Late arrivals card) */
  late: string;
  ink: string;
  grid: string;
}
const LIGHT = {
  cards: { hours: '#2a78d6', days: '#1baf7a', avg: '#6250d6', missed: '#e34948', corrections: '#eda100' },
  accent: '#0d9488',
  ramp: ['#d6f5ec', '#a5e6d1', '#5fceb0', '#1fa98a', '#0b7a64'],
  off: '#e5e7eb', missing: '#dc2626', late: '#d97706', ink: '#0f172a', grid: '#e2e8f0',
};
const DARK = {
  cards: { hours: '#3987e5', days: '#199e70', avg: '#9085e9', missed: '#e66767', corrections: '#c98500' },
  accent: '#2dd4bf',
  ramp: ['#123b33', '#155e4f', '#13826b', '#1fa98a', '#5fceb0'],
  off: '#1f2937', missing: '#f87171', late: '#fbbf24', ink: '#f9fafb', grid: '#1f2937',
};
export function attendancePalette(mode: Mode, brandAccent?: string | null): AttendancePalette {
  const base = mode === 'dark' ? DARK : LIGHT;
  return { ...base, cards: { ...base.cards }, ramp: [...base.ramp], accent: brandAccent || base.accent };
}

/** A day's cell colour: grey with no hours (a day off), else the ramp by hours (0–4, 4–6, 6–8, 8–10, 10+). */
export function heatColour(hours: number | null | undefined, p: AttendancePalette): string {
  const h = Number(hours) || 0;
  if (h <= 0) return p.off;
  const i = h < 4 ? 0 : h < 6 ? 1 : h < 8 ? 2 : h < 10 ? 3 : 4;
  return p.ramp[i];
}
/** Black or white text on a heat cell (the darker three steps take white). */
export function heatInk(hours: number | null | undefined, mode: Mode): string {
  const h = Number(hours) || 0;
  if (mode === 'dark') return h >= 8 ? '#0f172a' : '#f9fafb';
  return h >= 8 ? '#ffffff' : '#0f172a';
}

/** 7.5 → "7 h 30 min"; 0 → "0 h"; 8 → "8 h". */
export function hoursWords(h: number | null | undefined, say: AttendanceSay = ENGLISH): string {
  const mins = Math.round((Number(h) || 0) * 60);
  const hh = Math.floor(mins / 60), mm = mins % 60;
  return mm ? say('hoursMins', { h: hh, m: mm }) : say('hoursOnly', { h: hh });
}
/** A616: 25 → "25 min late"; 70 → "1 h 10 min late"; 0 → "" (on time). */
export function lateWords(min: number | null | undefined, say: AttendanceSay = ENGLISH): string {
  const m = Math.round(Number(min) || 0);
  if (m <= 0) return '';
  return m >= 60 ? say('hoursLate', { time: hoursWords(m / 60, say) }) : say('minsLate', { m });
}
/** A616: minutes after midnight → "HH:MM" (a shift's start or end). */
export function clockOf(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** A616: a shift's times in words: "09:00 – 17:00", "18:00 – 06:00 (next day)". */
export function shiftTimes(s: { start_min: number; end_min: number }, say: AttendanceSay = ENGLISH): string {
  const times = `${clockOf(s.start_min)} – ${clockOf(s.end_min)}`;
  return s.end_min <= s.start_min && s.end_min !== 0 ? say('nextDay', { times }) : times;
}

/** An ISO instant's clock time in East Africa Time ("07:58"), — when none. */
export function clockEAT(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + 3 * 3_600_000).toISOString().slice(11, 16) : '—';
}
/** A weekday, Monday first (0 = Monday) → its word (Mon … Sun). */
export const weekdayWord = (i: number): WordOf<typeof PEOPLE_ATTENDANCE_WORDS> => `wd${((i % 7) + 7) % 7}` as WordOf<typeof PEOPLE_ATTENDANCE_WORDS>;
/** "2026-10-26" → "Mon 26". */
export function dayLabel(date: string, say: AttendanceSay = ENGLISH): string {
  const [y, m, d] = date.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return say('dayLabel', { wd: say(weekdayWord(wd)), d });
}

/**
 * The month view: the period's dates laid out in Monday-first weeks (null = a cell before the first or after the last
 * date). Every date appears exactly once.
 */
export function monthGrid(dates: readonly string[]): Array<Array<string | null>> {
  if (!dates.length) return [];
  const [y, m, d] = dates[0].split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const cells: Array<string | null> = [...Array(lead).fill(null), ...dates];
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
/** The week view (a bar a day) for a short period; the month view (the calendar) for a longer one. */
export const preferredView = (dates: readonly string[]): 'week' | 'month' => (dates.length <= 14 ? 'week' : 'month');

// ── The cloud's answer (GET /api/attendance/report) ─────────────────────────────────────────────────────────────────
export interface AttShift { in: string; out: string | null; minutes: number; long: boolean; inId: string; outId: string | null }
export interface AttCorrection { id: string; kind: 'added' | 'moved' | 'removed'; at: string | null; was: string | null; reason: string; byName: string | null; when: string }
/** A616: a branch's work shift (start / end in minutes after midnight; an end at or before the start is the next day). */
export interface AttWorkShift { id: string; branch_id: string; name: string; start_min: number; end_min: number; grace_min: number }
export interface AttDay {
  date: string; firstIn: string | null; lastOut: string | null; hours: number; minutes: number; shifts: AttShift[]; missingOut: boolean; long: boolean; corrections: AttCorrection[];
  shift?: { id: string; name: string; start_min: number; end_min: number } | null; lateMin?: number;
  /** A628 roaming: the branch(es) the day's device punches came from, most punches first ([0] is where they mostly were). */
  branches?: Array<{ id: string; name: string | null; punches: number }>;
}
export interface AttTotals { hours: number; daysWorked: number; avgHours: number; missedOuts: number; corrections: number; longShifts: number; lateDays?: number; lateMinutes?: number }
export interface AttPerson {
  key: string; person_id: string | null; user_id: string | null; name: string; attendance_no: number | null; attendance_only: boolean;
  active: boolean; branch_id: string | null; branch_name: string | null; totals: AttTotals; daily: Record<string, number>; missing: string[];
  late?: string[]; shift_id?: string | null;
  /** A628 roaming: date → the branch id the day's punches came from; `away` = the days away from their home branch. */
  daily_branch?: Record<string, string>; away?: string[];
  hourly_rate?: number | null; pay?: number | null; days?: AttDay[];
}
export interface AttReport {
  from: string; to: string; dates: string[]; payVisible: boolean; people: AttPerson[];
  team: { hours: number; people: number; missedOuts: number; corrections: number; pay?: number; lateDays?: number; lateMinutes?: number };
  /** A616: the shifts of the branches in the report (none: no lateness anywhere). */
  shifts?: AttWorkShift[];
  /** A628: names of every branch the report refers to (home or roamed-to), for the Branch column. */
  branches?: Array<{ id: string; name: string }>;
}
/** A616: the report has shifts, so lateness is shown. */
export const hasShifts = (r: Pick<AttReport, 'shifts'>): boolean => (r.shifts?.length ?? 0) > 0;
/** A628: the report shows the Branch column once someone was away from their home branch (several branches in play). */
export const hasRoaming = (r: Pick<AttReport, 'people'>): boolean => r.people.some((p) => (p.away?.length ?? 0) > 0);
/** A628: a branch id → its name, from the report's own branch list (covers branches the page itself may not know). */
export function attBranchName(r: Pick<AttReport, 'branches'>, id: string | null | undefined): string | null {
  if (!id) return null;
  return r.branches?.find((b) => b.id === id)?.name ?? null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-10-02" → "02-Oct-2026": the daily log's date, as a person-readable device-style report shows it. */
function fmtLogDate(date: string): string {
  const [y, m, d] = date.split('-');
  return m && d ? `${d}-${MONTHS[+m - 1] ?? m}-${y}` : date;
}
/** Signed in at least once in the period = a day with a real check-in (a correction-only day has firstIn null). */
export function signedInPeriod(p: Pick<AttPerson, 'days'>): boolean {
  return (p.days ?? []).some((d) => d.firstIn);
}

/**
 * The Excel download, as a device-style report. Needs /report?days=all so every person carries their per-day times.
 *   1. "Attendance Summary" — the daily log: one row per person per day they ACTUALLY clocked (a check-in present), so the
 *      sheet is not padded with blank rows for days off or for people who never came in.
 *   2. "Summary by Employee" — one row per person who signed in at least once: days worked, total and average hours.
 *   3. "Not signed in" — active people enrolled on a device but with NO clock-in in the whole period, kept out of 1 and 2
 *      and listed on their own so they are flagged, not buried in a long list of blanks.
 */
export function attendanceSheets(r: AttReport): ReportSheet[] {
  const pay = r.payVisible === true;
  const late = hasShifts(r);
  const roam = hasRoaming(r);   // A628: a Branch / Days-elsewhere column only once someone was away from home
  const people = [...r.people].sort((a, b) => a.name.localeCompare(b.name) || (a.attendance_no ?? 0) - (b.attendance_no ?? 0));
  const worked = people.filter(signedInPeriod);
  const absent = people.filter((p) => p.active && !signedInPeriod(p));   // enrolled + active, but never clocked this period

  const log: ReportSheet = {
    name: 'Attendance Summary',
    columns: [
      { key: 'emp', label: 'Emp ID' }, { key: 'name', label: 'Name' }, { key: 'date', label: 'Date' },
      ...(roam ? [{ key: 'branch', label: 'Branch' }] : []),
      { key: 'in', label: 'Check-in' }, { key: 'out', label: 'Check-out' }, { key: 'hours', label: 'Hours Worked', dp: 2 },
      ...(late ? [{ key: 'late', label: 'Minutes late' }] : []),
    ],
    rows: worked.flatMap((p) => (p.days ?? []).filter((d) => d.firstIn).map((d) => ({
      emp: p.attendance_no ?? '', name: p.name, date: fmtLogDate(d.date),
      ...(roam ? { branch: d.branches?.[0]?.name ?? p.branch_name ?? '' } : {}),
      in: clockEAT(d.firstIn), out: clockEAT(d.lastOut), hours: d.hours,
      ...(late ? { late: d.lateMin ?? 0 } : {}),
    }))),
  };

  const summary: ReportSheet = {
    name: 'Summary by Employee',
    columns: [
      { key: 'emp', label: 'Emp ID' }, { key: 'name', label: 'Name' }, { key: 'branch', label: roam ? 'Home branch' : 'Branch' },
      { key: 'days', label: 'Days Worked' }, { key: 'hours', label: 'Total Hours', dp: 2 }, { key: 'avg', label: 'Avg Hours/Day', dp: 2 },
      { key: 'missed', label: 'Missed punch-outs' },
      ...(roam ? [{ key: 'away', label: 'Days at another branch' }] : []),
      ...(late ? [{ key: 'lateDays', label: 'Days late' }, { key: 'lateMin', label: 'Minutes late' }] : []),
      ...(pay ? [{ key: 'rate', label: 'Hourly rate', money: true }, { key: 'pay', label: 'Estimated pay', money: true }] : []),
    ],
    rows: worked.map((p) => ({
      emp: p.attendance_no ?? '', name: p.name, branch: p.branch_name ?? '',
      days: p.totals.daysWorked, hours: p.totals.hours, avg: p.totals.avgHours, missed: p.totals.missedOuts,
      ...(roam ? { away: p.away?.length ?? 0 } : {}),
      ...(late ? { lateDays: p.totals.lateDays ?? 0, lateMin: p.totals.lateMinutes ?? 0 } : {}),
      ...(pay ? { rate: p.hourly_rate ?? '', pay: p.pay ?? '' } : {}),
    })),
  };

  const notSignedIn: ReportSheet = {
    name: 'Not signed in',
    columns: [{ key: 'emp', label: 'Emp ID' }, { key: 'name', label: 'Name' }, { key: 'branch', label: 'Branch' }],
    rows: absent.map((p) => ({ emp: p.attendance_no ?? '', name: p.name, branch: p.branch_name ?? '' })),
  };

  return [log, summary, notSignedIn];
}
