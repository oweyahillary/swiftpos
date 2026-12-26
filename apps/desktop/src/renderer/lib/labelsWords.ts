/**
 * labelsWords.ts — A574: the Labels tab (Manager › Stock › Labels) in each business type's words. The tab and its
 * barcodes work the same for every type (restaurant, cafe, retail, minimart, parking, petrol_station, other); only what
 * labels are for is said differently. Owner, 2026-10-23: "let us not forget other business in the tills all this changes
 * should also be taking shape on them based on how they operate".
 *
 * Multilingual: the words are the tab's own list (@zaptill/core/words/office/catalogue/labels, intro*), said in the
 * screen's language by the `say` the tab passes (useWords(CATALOGUE_LABELS_WORDS)). Only the list's TYPE is imported, so
 * this file still loads on its own (a test passes its own say); the type is read as shared/businessTerms.ts
 * businessTypeOf reads it.
 */
import type { Say } from '@zaptill/core/words/define';
import type { CATALOGUE_LABELS_WORDS } from '@zaptill/core/words/office/catalogue/labels';

type LabelsSay = Say<(typeof CATALOGUE_LABELS_WORDS)['en']>;

/** A574: what labels are for, in each business type's words (the tab is the same for every type). */
export function labelsIntro(type: string | null | undefined, say: LabelsSay): string {
  const t = String(type ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (t === 'restaurant' || t === 'cafe') return say('introFood');
  if (t === 'petrol_station') return say('introPetrol');
  if (t === 'parking') return say('introParking');
  return say('introShop');
}
