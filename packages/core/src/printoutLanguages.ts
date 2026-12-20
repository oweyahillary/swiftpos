/**
 * Each printout's languages, ready for shared/printing (PrintContext.languages) — the ONE place the desktop's print
 * bridge and the web POS turn the owner's settings into what a receipt, a kitchen ticket and a dispatch ticket say
 * (docs/SCOPE-MULTILINGUAL.md §5.3; owner, 2026-12-20: "each receipt should be independent").
 *
 * The words are the catalogues' `print.*` keys, through the same translator as the screens (plural forms, English for a
 * word not translated yet). shared/printing has no dependencies, so it receives them as plain objects (its PrintLanguage
 * shape: code, dir, latin, say).
 */
import { createTranslator, type MessageCatalogue, type MessageVars } from './i18n';
import { languageInfo, printLanguagesFor, PRINT_DOCUMENTS, type PrintDocument, type PrintLanguages } from './languages';

/** shared/printing's PrintLanguage, structurally (core does not import the printing package). */
export interface PrintoutLanguage {
  code: string;
  dir: 'ltr' | 'rtl';
  latin: boolean;
  say: (key: string, vars?: MessageVars) => string;
}

export type PrintoutLanguages = Record<PrintDocument, PrintoutLanguage[]>;

/**
 * The three printouts' languages, in print order, from the owner's choices (`modes`) and the second language IN FORCE
 * (`second` — secondLanguageIn applied: null when the admin portal's switch is off). `catalogues` holds at least English;
 * a language whose words are not loaded prints English words — never a key.
 */
export function printoutLanguages(
  modes: PrintLanguages,
  second: string | null,
  catalogues: Readonly<Record<string, MessageCatalogue>>,
): PrintoutLanguages {
  const voices = new Map<string, PrintoutLanguage>();
  const voice = (code: string): PrintoutLanguage => {
    const had = voices.get(code);
    if (had) return had;
    const info = languageInfo(code);
    const tr = createTranslator(code, catalogues);
    const v: PrintoutLanguage = {
      code,
      dir: info?.dir ?? 'ltr',
      latin: info?.latinScript ?? true,
      say: (key, vars) => tr.t(`print.${key}`, vars),
    };
    voices.set(code, v);
    return v;
  };
  const out = {} as PrintoutLanguages;
  for (const doc of PRINT_DOCUMENTS) {
    // A second language whose words are not here prints English: drawn "print.receipt.total" is worse than English.
    const langs = printLanguagesFor(doc, modes, second).filter((code) => !!catalogues[code]);
    out[doc] = (langs.length ? langs : ['en']).map(voice);
  }
  return out;
}

/** Is anything printed in a language other than English? (The desktop warms its drawing window only then.) */
export function printsBeyondEnglish(langs: PrintoutLanguages): boolean {
  return PRINT_DOCUMENTS.some((d) => langs[d].some((l) => l.code !== 'en'));
}
