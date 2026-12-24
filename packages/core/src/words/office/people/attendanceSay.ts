/**
 * attendanceSay — the Attendance screens' hours, days and shift times that the dashboard's attendance view
 * (apps/dashboard/src/lib/attendanceView.ts: hoursWords, lateWords, shiftTimes, dayLabel) gives in English, said in the
 * screen's language (multilingual phase 4). That file stays as it is (the Excel export and its tests read the English).
 */
import type { Say, WordOf } from '../../define';
import { PEOPLE_ATTENDANCE_WORDS } from './attendance';

type AttSay = Say<(typeof PEOPLE_ATTENDANCE_WORDS)['en']>;
type AttWord = WordOf<typeof PEOPLE_ATTENDANCE_WORDS>;

/** 7.5 → "7 h 30 min"; 8 → "8 h" (hoursWords). */
export function sayHours(h: number | null | undefined, w: AttSay): string {
  const mins = Math.round((Number(h) || 0) * 60);
  const hh = Math.floor(mins / 60), mm = mins % 60;
  return mm ? w('hoursMins', { h: hh, m: mm }) : w('hoursOnly', { h: hh });
}

/** 25 → "25 min late"; 70 → "1 h 10 min late"; 0 → "" (lateWords). */
export function sayLate(min: number | null | undefined, w: AttSay): string {
  const m = Math.round(Number(min) || 0);
  if (m <= 0) return '';
  return m >= 60 ? w('hoursLate', { time: sayHours(m / 60, w) }) : w('minsLate', { m });
}

const clock = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** "09:00 – 17:00", "18:00 – 06:00 (next day)" (shiftTimes). */
export function sayShiftTimes(s: { start_min: number; end_min: number }, w: AttSay): string {
  const times = `${clock(s.start_min)} – ${clock(s.end_min)}`;
  return s.end_min <= s.start_min && s.end_min !== 0 ? w('nextDay', { times }) : times;
}

/** A weekday, Monday first (0 = Monday) → its key. */
export const weekdayWord = (i: number): AttWord => (`wd${i}` as AttWord);

/** "2026-10-26" → "Mon 26" (dayLabel). */
export function sayDay(date: string, w: AttSay): string {
  const [y, m, d] = date.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return w('dayLabel', { wd: w(weekdayWord(wd)), d });
}
