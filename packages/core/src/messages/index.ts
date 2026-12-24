/**
 * The words, by language. English ships with every screen (it is the base and the fallback); each other language is
 * its own module, loaded the first time a screen switches to it. It is still bundled with the app, never fetched from
 * the cloud, so a POS works offline in any language. Only the start-up chunk stays small (the POS's 460 kB budget,
 * apps/desktop/test/lazy-load-a517.test.mjs).
 *
 * A language listed in languages.ts must have a loader here, and the other way round (tests/i18n-foundation.test.mjs).
 * Code that needs every language at once (the tests, a printout made away from a screen) imports messages/all.
 */
import type { MessageCatalogue, MessageEntry } from '../i18n';
import type { ScreenKey } from '../words/index';
import type { OfficeKey } from '../words/office/index';
import type { ServerKey } from '../words/server/index';
import { en } from './en';

/** A key ZapTill translates — the keys of the English catalogue. */
export type MessageKey = keyof typeof en;

/**
 * A translation: EVERY English key, every POS screen word list's key (words/index.ts) and every back-office word list's
 * key (words/office/index.ts, phase 4) and every server word list's key (words/server/index.ts, phase 5: the refusals a
 * screen says by code, the client's emails and notifications), each plain words or plural forms. The compiler refuses a
 * missing key.
 */
export type Catalogue = Readonly<Record<MessageKey | ScreenKey | OfficeKey | ServerKey, MessageEntry>>;

/** What a screen has before it loads anything: English. */
export const BASE_CATALOGUES: Readonly<Record<string, MessageCatalogue>> = { en };

/** Each language's loader. English is already loaded; it is listed so every language has one. */
export const CATALOGUE_LOADERS: Readonly<Record<string, () => Promise<MessageCatalogue>>> = {
  en: async () => en,
  ar: () => import('./ar').then((m) => m.ar),
  sw: () => import('./sw').then((m) => m.sw),
};

/** A language's words, or null when ZapTill has none for it (the screen stays in English). */
export function loadCatalogue(lang: string): Promise<MessageCatalogue | null> {
  const load = CATALOGUE_LOADERS[lang];
  return load ? load() : Promise.resolve(null);
}
