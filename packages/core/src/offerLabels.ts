/**
 * offerLabels.ts — an offer in words for the screens that list offers (the dashboard's Offers page, the desktop's Offers
 * screen): what it does, when it runs, and the word of a refusal (cleanOffer's, or the cloud's — both English). Kept apart from the engine (./offers.ts), which the POS
 * loads at start-up to price a cart — these are read only on the Offers screens, so they stay out of the POS's start-up
 * chunk (apps/desktop/test/lazy-load-a517). Said in the screen's words (PEOPLE_OFFERS_WORDS, its useWords).
 */
import type { Say, WordOf } from './words/define';
import { PEOPLE_OFFERS_WORDS } from './words/office/people/offers';
import type { Offer } from './offers';

export type OffersSay = Say<(typeof PEOPLE_OFFERS_WORDS)['en']>;
type OffersWord = WordOf<typeof PEOPLE_OFFERS_WORDS>;

/** A refusal's word (one of the list's err* words). */
export type OfferRefusal = Extract<OffersWord, `err${string}`>;
const REFUSALS = (Object.keys(PEOPLE_OFFERS_WORDS.en) as OffersWord[]).filter((k): k is OfferRefusal => k.startsWith('err'));

/** The word of a refusal that came as English (cleanOffer's error, the cloud's answer), or null (say it as it came). */
export function offerRefusalWord(english: string | null | undefined): OfferRefusal | null {
  return REFUSALS.find((k) => PEOPLE_OFFERS_WORDS.en[k] === english) ?? null;
}

const WEEK_MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
/** A day of the week (0 = Sunday, as offers store it) → its word. */
export const offerDayWord = (d: number): OffersWord => (`day${d}` as OffersWord);

/** The days in words, Monday first, as menu hours word them: "Mon–Fri", "Sat, Sun", "Fri–Sun", "Mon–Wed, Fri". */
function offerDaysLabel(days: readonly number[], say: OffersSay): string {
  const idx = WEEK_MON_FIRST.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const runs: number[][] = [];
  for (const i of idx) { const r = runs[runs.length - 1]; if (r && r[r.length - 1] === i - 1) r.push(i); else runs.push([i]); }
  const name = (i: number) => say(offerDayWord(WEEK_MON_FIRST[i]));
  return runs.map((r) => (r.length >= 3 ? `${name(r[0])}–${name(r[r.length - 1])}` : r.map(name).join(', '))).join(', ');
}

/** "Mon–Fri · 16:00–19:00 · 2026-10-01 to 2026-10-31" — or "Every day", in the screen's words. */
export function offerWhenLabel(o: Pick<Offer, 'days' | 'start_time' | 'end_time' | 'start_date' | 'end_date'>, say: OffersSay): string {
  const parts: string[] = [];
  parts.push(o.days && o.days.length && o.days.length < 7 ? offerDaysLabel(o.days, say) : say('everyDay'));
  if (o.start_time && o.end_time) parts.push(`${o.start_time}–${o.end_time}`);
  if (o.start_date || o.end_date) parts.push(say('dateRange', { from: o.start_date ?? '…', to: o.end_date ?? '…' }));
  return parts.join(' · ');
}

/** "20% off", "Buy 2 get 1 free", "Spend 2,000 get 10% off", "Meal for 850: …", in the screen's words. */
export function offerWhatLabel(o: Offer, productName: (id: string) => string, say: OffersSay): string {
  const m = (v: number) => v.toLocaleString('en-KE', { maximumFractionDigits: 2 });
  switch (o.kind) {
    case 'percent_off': return say('whatPercent', { value: m(o.value) });
    case 'amount_off': return say('whatAmount', { value: m(o.value) });
    case 'special_price': return say('whatSpecial', { value: m(o.value) });
    case 'buy_get': return o.get_product_id
      ? say('whatBuyGetItem', { buy: o.buy_qty, get: o.get_qty, item: productName(o.get_product_id) })
      : say('whatBuyGet', { buy: o.buy_qty, get: o.get_qty });
    case 'spend_get': return say(o.spend_type === 'percent' ? 'whatSpendPercent' : 'whatSpendAmount', { min: m(o.min_spend), value: m(o.value) });
    case 'meal': return say('whatMeal', { value: m(o.value), parts: o.meal_items.map((p) => `${p.qty} × ${p.label || say('partItem')}`).join(' + ') });
  }
  return '';
}
