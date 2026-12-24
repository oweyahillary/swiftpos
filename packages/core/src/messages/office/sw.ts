/**
 * Every back-office word in this language (multilingual phase 4): the chrome and common words, then each area's.
 * Spread into ../sw.ts.
 */
import type { MessageEntry } from '../../i18n';
import type { OfficeKey } from '../../words/office/index';
import { SW_OFFICE_BASE } from './base.sw';
import { SW_OFFICE_DAILY } from './daily.sw';
import { SW_OFFICE_REPORTS } from './reports.sw';
import { SW_OFFICE_CATALOGUE } from './catalogue.sw';
import { SW_OFFICE_PEOPLE } from './people.sw';
import { SW_OFFICE_SETTINGS } from './settings.sw';
import { SW_OFFICE_SETUP } from './setup.sw';

export const SW_OFFICE: Readonly<Record<OfficeKey, MessageEntry>> = {
  ...SW_OFFICE_BASE, ...SW_OFFICE_DAILY, ...SW_OFFICE_REPORTS, ...SW_OFFICE_CATALOGUE, ...SW_OFFICE_PEOPLE, ...SW_OFFICE_SETTINGS, ...SW_OFFICE_SETUP,
};
