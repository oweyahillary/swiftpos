/**
 * server.screen.common — the small words the cloud's screen sentences are built from (multilingual phase 5, part C): a
 * list said "a, b and c", "3 more", the weekdays and parts of the day, a time slot, and the counted words ("3 days",
 * "1 order") that a sentence takes as a value (./phrase.ts). `{n}` is the number as written ("1,234"); `count` (a
 * number) picks the plural form.
 */
import { defineWords } from '../../define';

export const SCREEN_COMMON_WORDS = defineWords('server.screen.common', {
  // ── a list: "a, b and c" (./say.ts joins it) ──
  listSep: ', ',
  listAnd: '{rest} and {last}',
  more: { one: '{count} more', other: '{count} more' },
  // ── the weekdays, Monday first (0 = Monday, as the cloud counts them) ──
  day_0: 'Monday', day_1: 'Tuesday', day_2: 'Wednesday', day_3: 'Thursday', day_4: 'Friday', day_5: 'Saturday', day_6: 'Sunday',
  /** "Fridays" — a weekday as a habit */
  days_0: 'Mondays', days_1: 'Tuesdays', days_2: 'Wednesdays', days_3: 'Thursdays', days_4: 'Fridays', days_5: 'Saturdays', days_6: 'Sundays',
  dayShort_0: 'Mon', dayShort_1: 'Tue', dayShort_2: 'Wed', dayShort_3: 'Thu', dayShort_4: 'Fri', dayShort_5: 'Sat', dayShort_6: 'Sun',
  // ── the months, short ("4 Dec") ──
  month_1: 'Jan', month_2: 'Feb', month_3: 'Mar', month_4: 'Apr', month_5: 'May', month_6: 'Jun',
  month_7: 'Jul', month_8: 'Aug', month_9: 'Sep', month_10: 'Oct', month_11: 'Nov', month_12: 'Dec',
  date: '{day} {month}',
  // ── the parts of the day, mid-sentence ("at lunch") ──
  part_morning: 'morning', part_lunch: 'lunch', part_afternoon: 'afternoon', part_evening: 'evening', part_late: 'late',
  /** "Friday 18:00–21:00" */
  slot: '{day} {from}–{to}',
  // ── counted words ──
  nDays: { one: '{count} day', other: '{count} days' },
  nOrders: { one: '{count} order', other: '{count} orders' },
  nItems: { one: '{count} item', other: '{count} items' },
  nWeeks: { one: '{count} week', other: '{count} weeks' },
  nShifts: { one: '{count} shift', other: '{count} shifts' },
  nTimes: { one: '{count} time', other: '{count} times' },
});
