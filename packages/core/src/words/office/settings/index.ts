/**
 * office/settings — the back office's settings area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Settings: business profile, branding, printers and stations, devices, users, staff and roles, kitchen display and
 * tickets, customer screen, scale labels, floor plan, owner controls (web) and the desktop's Printing, Staff and Branding.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.settings.<screen>', {…})`,
 * listed in SETTINGS_SETS below. Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts, typed by SettingsKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { SETTINGS_PRINTING_WORDS, SETTINGS_TECH_BRANDING_WORDS } from './printing';
import { SETTINGS_PRINTERS_WORDS } from './printers';
import { SETTINGS_BRANDING_WORDS } from './branding';
import { SETTINGS_BRANCH_WORDS } from './branch';
import { SETTINGS_CREDIT_WORDS } from './credit';
import { SETTINGS_KITCHEN_WORDS } from './kitchen';
import { SETTINGS_FLOOR_PLAN_WORDS } from './floorPlan';
import { SETTINGS_SCALE_LABELS_WORDS } from './scaleLabels';
import { SETTINGS_ITEM_CODES_WORDS } from './itemCodes';
import { SETTINGS_STATIONS_WORDS } from './stations';
import { SETTINGS_POS_OPTIONS_WORDS } from './posOptions';
import { SETTINGS_PROFILE_WORDS } from './profile';
import { SETTINGS_DEVICES_WORDS } from './devices';
import { SETTINGS_STAFF_WORDS } from './staff';
import { SETTINGS_ROLES_WORDS } from './roles';
import { SETTINGS_PICKER_WORDS } from './picker';
import { SETTINGS_PERMISSIONS_WORDS } from './permissions';
import { SETTINGS_CUSTOMER_SCREEN_WORDS } from './customerScreen';
import { SETTINGS_ACCOUNT_WORDS } from './account';
import { SETTINGS_PAGE_WORDS } from './page';
import { SETTINGS_SECTIONS_WORDS } from './sections';

export const SETTINGS_SETS = [SETTINGS_TECH_BRANDING_WORDS, SETTINGS_PRINTING_WORDS, SETTINGS_PRINTERS_WORDS, SETTINGS_BRANDING_WORDS, SETTINGS_BRANCH_WORDS, SETTINGS_CREDIT_WORDS, SETTINGS_KITCHEN_WORDS, SETTINGS_FLOOR_PLAN_WORDS, SETTINGS_SCALE_LABELS_WORDS, SETTINGS_ITEM_CODES_WORDS, SETTINGS_STATIONS_WORDS, SETTINGS_POS_OPTIONS_WORDS, SETTINGS_PROFILE_WORDS, SETTINGS_DEVICES_WORDS, SETTINGS_STAFF_WORDS, SETTINGS_ROLES_WORDS, SETTINGS_PICKER_WORDS, SETTINGS_PERMISSIONS_WORDS, SETTINGS_CUSTOMER_SCREEN_WORDS, SETTINGS_ACCOUNT_WORDS, SETTINGS_PAGE_WORDS, SETTINGS_SECTIONS_WORDS] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write it. */
export type SettingsKey = KeysOf<(typeof SETTINGS_SETS)[number]>;
