/**
 * Every language's words at once. Use this where loading on demand makes no sense: the tests, and a printout made in a
 * process without a screen. A screen imports messages/index and loads its one language (loadCatalogue).
 */
import type { MessageCatalogue } from '../i18n';
import { en } from './en';
import { ar } from './ar';
import { sw } from './sw';

export const CATALOGUES: Readonly<Record<string, MessageCatalogue>> = { en, ar, sw };
