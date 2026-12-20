/**
 * The till's printout languages (docs/SCOPE-MULTILINGUAL.md §5.3): the owner's choice per printout (receipt, kitchen,
 * dispatch), cached from /api/pos/init (deviceConfig.getLanguageSettings — the admin portal's switch already applied),
 * turned into shared/printing's PrintContext.languages by core's printoutLanguages.
 *
 * undefined = English everywhere: the printouts are byte for byte what they were before languages.
 */
import type { PrintLanguagesByKind } from '@swiftpos/printing';
import { printoutLanguages, printsBeyondEnglish } from '@zaptill/core/printoutLanguages';
import { CATALOGUES } from '@zaptill/core/messages/all';
import { getLanguageSettings } from '../deviceConfig';

export function tillPrintLanguages(): PrintLanguagesByKind | undefined {
  try {
    const { second, printLanguages } = getLanguageSettings();
    if (!second) return undefined;
    const langs = printoutLanguages(printLanguages, second, CATALOGUES);
    return printsBeyondEnglish(langs) ? langs : undefined;
  } catch (err) {
    console.error('[print] printout languages unreadable — printing in English:', err);
    return undefined;
  }
}
