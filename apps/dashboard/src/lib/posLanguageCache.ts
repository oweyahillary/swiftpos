/**
 * The web POS's languages, cached on the device (docs/SCOPE-MULTILINGUAL.md) — the web POS and the Android Shop POS (which
 * runs the web POS's screens). Plain module, no React: the screens read it through PosLanguages
 * (context/LanguageProviders.tsx), the printouts through webPrintLanguages (lib/buildReceiptOrder.ts).
 *
 * Fed by /api/pos/init (usePOSData → rememberPosLanguages); cached so the PIN pad and the printouts keep the last-known
 * languages offline.
 */
import { defaultLanguageOf, printLanguagesStored, secondLanguageIn, ENGLISH_PRINTOUTS, businessNameSecondIn,
  businessNameOrderOf, businessNameLines, DEFAULT_BUSINESS_NAME_ORDER,
  type BusinessNameLine, type BusinessNameOrder, type DefaultLanguageMode, type PrintLanguages } from '@zaptill/core/languages';
import { BASE_CATALOGUES, loadCatalogue } from '@zaptill/core/messages/index';
import type { MessageCatalogue } from '@zaptill/core/i18n';
import { printoutLanguages, printsBeyondEnglish, type PrintoutLanguages } from '@zaptill/core/printoutLanguages';

const CACHE_KEY = 'zaptill.pos.languages';
export const POS_LANGUAGES_EVENT = 'zaptill:pos-languages';

export interface PosLanguageCache {
  /** The second language IN FORCE (the admin portal's switch applied); null = English only. */
  second: string | null;
  defaultLanguage: DefaultLanguageMode;
  /** Each printout's language: English, the second, or both. */
  printLanguages: PrintLanguages;
  /** The business's name in the second language to show above the English one (null = none, or no second language). */
  businessNameSecond: string | null;
  /** Owner 2026-12-21: the order the names show in, on every screen and the receipt. */
  businessNameOrder: BusinessNameOrder;
}

export function readPosLanguages(): PosLanguageCache {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return {
      second: typeof v?.second === 'string' && v.second ? v.second : null,
      defaultLanguage: defaultLanguageOf(v?.defaultLanguage),
      printLanguages: printLanguagesStored(v?.printLanguages),
      businessNameSecond: typeof v?.second === 'string' && v.second ? businessNameSecondIn(v.second, v?.businessNameSecond) : null,
      businessNameOrder: businessNameOrderOf(v?.businessNameOrder),
    };
  } catch {
    return { second: null, defaultLanguage: 'en', printLanguages: { ...ENGLISH_PRINTOUTS }, businessNameSecond: null,
      businessNameOrder: DEFAULT_BUSINESS_NAME_ORDER };
  }
}

// The printouts are made synchronously (a sale prints at once), so the second language's words are loaded AHEAD — as
// soon as it is known. Until they arrive a printout is English, never keys.
const printCatalogues: Record<string, MessageCatalogue> = { ...BASE_CATALOGUES };
function preload(lang: string | null): void {
  if (!lang || printCatalogues[lang]) return;
  loadCatalogue(lang).then((cat) => { if (cat) printCatalogues[lang] = cat; }).catch(() => { /* English until next time */ });
}
try { preload(readPosLanguages().second); } catch { /* no window (a test) */ }

/**
 * usePOSData calls this with each /api/pos/init answer. An older cloud that sends no language settings leaves the cache
 * alone.
 */
export function rememberPosLanguages(init: { posFeatures?: unknown; secondLanguage?: unknown; defaultLanguage?: unknown; printLanguages?: unknown; businessNameSecond?: unknown; businessNameOrder?: unknown }): void {
  if (typeof init.secondLanguage !== 'string') return;
  const second = secondLanguageIn((init.posFeatures ?? null) as Record<string, unknown> | null, init.secondLanguage);
  const next: PosLanguageCache = {
    second,
    businessNameSecond: businessNameSecondIn(second, init.businessNameSecond),
    businessNameOrder: businessNameOrderOf(init.businessNameOrder),
    defaultLanguage: defaultLanguageOf(init.defaultLanguage),
    printLanguages: printLanguagesStored(init.printLanguages),
  };
  try { window.localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* storage off: this session only */ }
  preload(next.second);
  window.dispatchEvent(new CustomEvent(POS_LANGUAGES_EVENT, { detail: next }));
}

/**
 * The business's names, top to bottom, in the owner's order (owner, 2026-12-21) — for the sign-in screen, the receipt
 * view and the printed receipt. `hasLogo` = the client's logo shows (or prints) above them. undefined = the cache could
 * not be read: the English name alone, as before.
 */
export function webReceiptNameLines(english: string, hasLogo: boolean): BusinessNameLine[] | undefined {
  try {
    const s = readPosLanguages();
    return businessNameLines({ order: s.businessNameOrder, english, second: s.second, shown: s.businessNameSecond, hasLogo });
  } catch {
    return undefined;
  }
}

/** The printouts' languages for shared/printing (PrintContext.languages); undefined = English, as before languages. */
export function webPrintLanguages(): PrintoutLanguages | undefined {
  try {
    const { second, printLanguages } = readPosLanguages();
    if (!second) return undefined;
    const langs = printoutLanguages(printLanguages, second, printCatalogues);
    return printsBeyondEnglish(langs) ? langs : undefined;
  } catch {
    return undefined;
  }
}
