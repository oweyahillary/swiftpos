/**
 * analyticsSaid.ts — A575's analytics words (@zaptill/core/analyticsTerms) in the page's language (multilingual phase 4).
 *
 * analyticsWords(type) stays the English: what the Excel sheets and report names carry, and what the cloud's cards use.
 * The screen shows useAnalyticsWords(type) — the same fields, food-service (f_) or shop (s_), from the reports area's
 * word list. analyticsTerms.ts is shared with the catalogue area, so it keeps its English and no `say` parameter here.
 */
import { useMemo } from 'react';
import { useWords } from '@zaptill/ui/i18n';
import { isFoodService } from '@zaptill/core/businessTerms';
import type { AnalyticsWords } from '@zaptill/core/analyticsTerms';
import { REPORTS_TERMS_WORDS } from '@zaptill/core/words/office/reports/terms';

const FIELDS: (keyof AnalyticsWords)[] = ['itemsArea', 'itemsTells', 'matrix', 'onYourList', 'costOfSales', 'costBill', 'costOf',
  'unitCost', 'thinCheck', 'removedItems', 'voidsNote'];

/** The business type's analytics words, shown. */
export function useAnalyticsWords(type: string | null | undefined): AnalyticsWords {
  const w = useWords(REPORTS_TERMS_WORDS);
  const food = isFoodService(type);
  return useMemo(() => Object.fromEntries(FIELDS.map((f) => [f, w(`${food ? 'f' : 's'}_${f}` as keyof typeof REPORTS_TERMS_WORDS.en)])) as unknown as AnalyticsWords,
    [w, food]);
}
