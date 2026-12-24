/**
 * Every back-office word list (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4): the chrome and the common words,
 * then each area's lists (office/<area>/index.ts). Kept apart from the POS's lists (words/index.ts) so the POS screens'
 * suite and the back office's each check their own, and each area can grow without touching another's files.
 *
 * Screens import their own list directly; this index is for the type of the other languages' catalogues and the tests.
 */
import type { KeysOf, WordSet } from '../define';
import { OFFICE_NAV_WORDS } from './nav';
import { OFFICE_COMMON_WORDS } from './common';
import { DAILY_SETS, type DailyKey } from './daily/index';
import { REPORTS_SETS, type ReportsKey } from './reports/index';
import { CATALOGUE_SETS, type CatalogueKey } from './catalogue/index';
import { PEOPLE_SETS, type PeopleKey } from './people/index';
import { SETTINGS_SETS, type SettingsKey } from './settings/index';
import { SETUP_SETS, type SetupKey } from './setup/index';

/** The chrome and the common words (messages/office/base.*). */
export const OFFICE_BASE_SETS = [OFFICE_NAV_WORDS, OFFICE_COMMON_WORDS] as const;
export type OfficeBaseKey = KeysOf<(typeof OFFICE_BASE_SETS)[number]>;

/** Each area's lists, by area — the tests read every one. */
export const OFFICE_AREAS: Readonly<Record<string, readonly WordSet[]>> = {
  base: OFFICE_BASE_SETS,
  daily: DAILY_SETS,
  reports: REPORTS_SETS,
  catalogue: CATALOGUE_SETS,
  people: PEOPLE_SETS,
  settings: SETTINGS_SETS,
  setup: SETUP_SETS,
};

export const OFFICE_WORD_SETS: readonly WordSet[] = Object.values(OFFICE_AREAS).flat();

/** Every back-office key, as the other languages' catalogues write them. */
export type OfficeKey = OfficeBaseKey | DailyKey | ReportsKey | CatalogueKey | PeopleKey | SettingsKey | SetupKey;
