/**
 * office/reports — the back office's reports area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Reports, Analytics, Watch list, Table turnover (web) and the desktop's Monthly pack.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.reports.<screen>', {…})`,
 * listed in REPORTS_SETS below. Arabic and Kiswahili in messages/office/reports.{ar,sw}.ts, typed by ReportsKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { REPORTS_PAGE_WORDS } from './page';
import { REPORTS_TERMS_WORDS } from './terms';
import { REPORTS_PHONE_WORDS } from './phone';
import { REPORTS_MONTHLY_WORDS } from './monthly';
import { REPORTS_MPESA_WORDS } from './mpesa';
import { REPORTS_WATCH_WORDS } from './watch';
import { REPORTS_TURNOVER_WORDS } from './turnover';
import { REPORTS_ANALYTICS_WORDS } from './analytics';
import { REPORTS_AREAS_WORDS } from './areas';
import { REPORTS_CHARTS_WORDS } from './charts';

export const REPORTS_SETS = [
  REPORTS_PAGE_WORDS,
  REPORTS_TERMS_WORDS,
  REPORTS_PHONE_WORDS,
  REPORTS_MONTHLY_WORDS,
  REPORTS_MPESA_WORDS,
  REPORTS_WATCH_WORDS,
  REPORTS_TURNOVER_WORDS,
  REPORTS_ANALYTICS_WORDS,
  REPORTS_AREAS_WORDS,
  REPORTS_CHARTS_WORDS,
] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write them. */
export type ReportsKey = KeysOf<(typeof REPORTS_SETS)[number]>;
