/**
 * office/daily — the back office's daily area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Overview, Orders / Sales, Expenses, Close Day / Close Branch / Shift reports, Open drawers, POS \& Days (web) and the desktop manager's Overview, Sales, Expenses and Close.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.daily.<screen>', {…})`,
 * listed in DAILY_SETS below. Arabic and Kiswahili in messages/office/daily.{ar,sw}.ts, typed by DailyKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { DAILY_PARTS_WORDS } from './parts';
import { DAILY_OVERVIEW_WORDS } from './overview';
import { DAILY_ORDERS_WORDS } from './orders';
import { DAILY_EXPENSES_WORDS } from './expenses';
import { DAILY_MGR_OVERVIEW_WORDS } from './mgrOverview';
import { DAILY_MGR_SALES_WORDS } from './mgrSales';
import { DAILY_SHIFTS_WORDS } from './shifts';
import { DAILY_TILLS_WORDS } from './tills';
import { DAILY_SUPPLIER_WORDS } from './supplier';
import { DAILY_DAY_CLOSE_WORDS } from './dayClose';
import { DAILY_BRANCH_CLOSE_WORDS } from './branchClose';
import { DAILY_COMMAND_WORDS } from './command';
import { DAILY_PRINTING_WORDS } from './printing';
import { DAILY_WHEN_WORDS } from './when';

export const DAILY_SETS = [DAILY_PARTS_WORDS, DAILY_OVERVIEW_WORDS, DAILY_ORDERS_WORDS, DAILY_EXPENSES_WORDS, DAILY_MGR_OVERVIEW_WORDS, DAILY_MGR_SALES_WORDS, DAILY_SHIFTS_WORDS, DAILY_TILLS_WORDS, DAILY_SUPPLIER_WORDS, DAILY_DAY_CLOSE_WORDS, DAILY_BRANCH_CLOSE_WORDS, DAILY_COMMAND_WORDS, DAILY_PRINTING_WORDS, DAILY_WHEN_WORDS] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write it. */
export type DailyKey = KeysOf<(typeof DAILY_SETS)[number]>;
