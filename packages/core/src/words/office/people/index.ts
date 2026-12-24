/**
 * office/people — the back office's people area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Attendance, Customers, Credit accounts, CRM, Offers, Discounts, Promotions, Approvals, Reservations (web) and the desktop's Offers, Combos and Attendance.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.people.<screen>', {…})`,
 * listed in PEOPLE_SETS below. Arabic and Kiswahili in messages/office/people.{ar,sw}.ts, typed by PeopleKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { PEOPLE_APPROVALS_WORDS } from './approvals';
import { PEOPLE_CREDIT_WORDS } from './credit';
import { PEOPLE_CUSTOMERS_WORDS } from './customers';
import { PEOPLE_OFFERS_WORDS } from './offers';
import { PEOPLE_DISCOUNTS_WORDS } from './discounts';
import { PEOPLE_PROMOTIONS_WORDS } from './promotions';
import { PEOPLE_RESERVATIONS_WORDS } from './reservations';
import { PEOPLE_ATTENDANCE_WORDS } from './attendance';

export const PEOPLE_SETS = [PEOPLE_APPROVALS_WORDS, PEOPLE_CREDIT_WORDS, PEOPLE_CUSTOMERS_WORDS, PEOPLE_OFFERS_WORDS, PEOPLE_DISCOUNTS_WORDS, PEOPLE_PROMOTIONS_WORDS, PEOPLE_RESERVATIONS_WORDS, PEOPLE_ATTENDANCE_WORDS] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write it. */
export type PeopleKey = KeysOf<(typeof PEOPLE_SETS)[number]>;
