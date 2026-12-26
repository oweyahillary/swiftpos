/**
 * offersSay — the Offers form's choice of kind, in each business type's words (A573): a food business reads burgers and
 * "Meal deal", a shop neutral examples and "Bundle" — keys into PEOPLE_OFFERS_WORDS, said by the screen. What an offer
 * does and when are core/offerLabels.ts's (offerWhatLabel, offerWhenLabel), and why it cannot be saved core/offers.ts's
 * (cleanOffer's reason), said through the same words. Web and desktop share them.
 */
import type { WordOf } from '../../define';
import type { OfferKind } from '../../../offers';
import { PEOPLE_OFFERS_WORDS } from './offers';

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

/** A day of the week (0 = Sunday, as offers store it) → its key (core/offerLabels.ts offerDayWord). */
export { offerDayWord as dayWord } from '../../../offerLabels';
