/**
 * Every back-office word in this language (multilingual phase 4): the chrome and common words, then each area's.
 * Spread into ../ar.ts.
 */
import type { MessageEntry } from '../../i18n';
import type { OfficeKey } from '../../words/office/index';
import { AR_OFFICE_BASE } from './base.ar';
import { AR_OFFICE_DAILY } from './daily.ar';
import { AR_OFFICE_REPORTS } from './reports.ar';
import { AR_OFFICE_CATALOGUE } from './catalogue.ar';
import { AR_OFFICE_PEOPLE } from './people.ar';
import { AR_OFFICE_SETTINGS } from './settings.ar';
import { AR_OFFICE_SETUP } from './setup.ar';

export const AR_OFFICE: Readonly<Record<OfficeKey, MessageEntry>> = {
  ...AR_OFFICE_BASE, ...AR_OFFICE_DAILY, ...AR_OFFICE_REPORTS, ...AR_OFFICE_CATALOGUE, ...AR_OFFICE_PEOPLE, ...AR_OFFICE_SETTINGS, ...AR_OFFICE_SETUP,
};
