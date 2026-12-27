/**
 * posFilter.ts — A279 (2026-09-28): say which filter the POS grid is showing.
 *
 * Owner idea 2026-09-15: the cashier POS shows category tabs but nothing says "you are looking at Soft Drinks only",
 * and a leftover search silently hides most of the menu ("No products found" with no way back but guessing). Built in
 * 0.6.18: a line under the tabs whenever a category or a search narrows the grid, with one Clear that restores All.
 *
 * Pure, so the test runs it.
 */
import { inEnglish, type Say } from '@zaptill/core/words/define';
import { SALE_WORDS } from '@zaptill/core/words/sale';

/** The sale screen's words (useWords(SALE_WORDS)); English by default (a test). */
export type SaleSay = Say<(typeof SALE_WORDS)['en']>;
const ENGLISH_SALE = inEnglish(SALE_WORDS);
export interface FilterState { categoryName: string | null; search: string; count: number }

/** The summary line, or null when the grid shows everything (All, no search). */
export function filterSummary(f: FilterState, say: SaleSay = ENGLISH_SALE): string | null {
  const q = f.search.trim();
  if (!f.categoryName && !q) return null;
  const what = [f.categoryName, q ? `"${q}"` : null].filter(Boolean).join(' · ');
  return say('filterShowing', { what, count: f.count });
}

/** What an empty grid says: why it is empty, so the cashier knows Clear will fix it. */
export function emptyGridMessage(f: FilterState, say: SaleSay = ENGLISH_SALE): string {
  return filterSummary(f, say) ? say('filterNoMatch') : say('gridEmpty');
}
