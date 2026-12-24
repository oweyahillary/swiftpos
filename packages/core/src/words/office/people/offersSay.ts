/**
 * offersSay — the Offers screens' words that core/offers.ts gives in English (offerWhatLabel, offerWhenLabel, cleanOffer's
 * reasons), said in the screen's language (multilingual phase 4). offers.ts stays as it is (the POS applies offers with
 * it and its tests read the English); these say the same thing through PEOPLE_OFFERS_WORDS. Web and desktop share them.
 */
import type { Say, WordOf } from '../../define';
import type { Offer, OfferKind } from '../../../offers';
import { PEOPLE_OFFERS_WORDS } from './offers';

type OffersSay = Say<(typeof PEOPLE_OFFERS_WORDS)['en']>;
type OffersWord = WordOf<typeof PEOPLE_OFFERS_WORDS>;

/** The offer kinds as the form offers them: a food business reads burgers and "Meal deal"; a shop neutral examples and "Bundle" (A573). */
export const offerKinds = (food: boolean): Array<{ kind: OfferKind; label: OffersWord; hint: OffersWord }> =>
  food
    ? [
        { kind: 'percent_off', label: 'kindPercent', hint: 'hintPercent' },
        { kind: 'amount_off', label: 'kindAmount', hint: 'hintAmountFood' },
        { kind: 'special_price', label: 'kindSpecial', hint: 'hintSpecialFood' },
        { kind: 'buy_get', label: 'kindBuyGet', hint: 'hintBuyGetFood' },
        { kind: 'spend_get', label: 'kindSpend', hint: 'hintSpend' },
        { kind: 'meal', label: 'kindMeal', hint: 'hintMealFood' },
      ]
    : [
        { kind: 'percent_off', label: 'kindPercent', hint: 'hintPercent' },
        { kind: 'amount_off', label: 'kindAmount', hint: 'hintAmountShop' },
        { kind: 'special_price', label: 'kindSpecial', hint: 'hintSpecialShop' },
        { kind: 'buy_get', label: 'kindBuyGet', hint: 'hintBuyGetShop' },
        { kind: 'spend_get', label: 'kindSpend', hint: 'hintSpend' },
        { kind: 'meal', label: 'kindBundle', hint: 'hintMealShop' },
      ];

/** A day of the week (0 = Sunday, as offers store it) → its key. */
export const dayWord = (d: number): OffersWord => (`day${d}` as OffersWord);

const WEEK_MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** The days in words, Monday first: "Mon–Fri", "Sat, Sun", "Mon–Wed, Fri" (as offerWhenLabel words them). */
function sayDays(days: readonly number[], say: OffersSay): string {
  const idx = WEEK_MON_FIRST.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const runs: number[][] = [];
  for (const i of idx) { const r = runs[runs.length - 1]; if (r && r[r.length - 1] === i - 1) r.push(i); else runs.push([i]); }
  const name = (i: number) => say(dayWord(WEEK_MON_FIRST[i]));
  return runs.map((r) => (r.length >= 3 ? `${name(r[0])}–${name(r[r.length - 1])}` : r.map(name).join(', '))).join(', ');
}

/** "Mon–Fri · 16:00–19:00 · 2026-10-01 to 2026-10-31" — or "Every day" (offerWhenLabel). */
export function sayOfferWhen(o: Pick<Offer, 'days' | 'start_time' | 'end_time' | 'start_date' | 'end_date'>, say: OffersSay): string {
  const parts: string[] = [];
  parts.push(o.days && o.days.length && o.days.length < 7 ? sayDays(o.days, say) : say('everyDay'));
  if (o.start_time && o.end_time) parts.push(`${o.start_time}–${o.end_time}`);
  if (o.start_date || o.end_date) parts.push(say('dateRange', { from: o.start_date ?? '…', to: o.end_date ?? '…' }));
  return parts.join(' · ');
}

/** "20% off", "Buy 2 get 1 free", "Spend 2,000 get 10% off", "Meal for 850: …" (offerWhatLabel). */
export function sayOfferWhat(o: Offer, productName: (id: string) => string, say: OffersSay): string {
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

/** cleanOffer's reason (English) → its words; anything else as it came. */
const OFFER_ERRORS: Record<string, OffersWord> = {
  'Choose what kind of offer this is.': 'errKind',
  'Give the offer a name the cashier and the receipt will show.': 'errName',
  'The offer ends before it starts.': 'errEndsBefore',
  'Give both a start and an end time, or neither.': 'errBothTimes',
  'The start and end times are the same.': 'errSameTimes',
  'Choose the products this offer is for.': 'errProducts',
  'Choose the categories this offer is for.': 'errCategories',
  'The % off must be between 1 and 100.': 'errPercent',
  'Enter the amount off each item.': 'errAmount',
  'Enter the special price.': 'errSpecial',
  'Enter how many to buy and how many are free.': 'errBuyGet',
  'Enter how much the customer must spend.': 'errMinSpend',
  'Enter the reward (an amount, or 1–100 %).': 'errReward',
  'Add the items that make up the meal.': 'errMealItems',
  "Enter the meal's price.": 'errMealPrice',
};
export function sayOfferError(error: string, say: OffersSay): string {
  return Object.prototype.hasOwnProperty.call(OFFER_ERRORS, error) ? say(OFFER_ERRORS[error]) : error;
}
