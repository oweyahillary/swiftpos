/**
 * payParts — the payment pieces both POS share (@zaptill/ui QuickCash, DiscountBox, TipPicker, BillSplit).
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'pos.payParts.<key>' (words/define.ts).
 * Generated with the catalogues from one list — edit all three together.
 */
import { defineWords } from './define';

export const PAY_PARTS_WORDS = defineWords('pos.payParts', {
  exact: 'Exact',
  discount: 'Discount',
  toggleMode: 'Toggle amount / percent',
  tip: 'Tip',
  tipIn: 'Tip ({currency})',
  clear: 'Clear',
  splitBill: 'Split the bill',
  evenly: 'Evenly',
  byItem: 'By item',
  people: 'People',
  guests: 'Guests',
  oneFewer: 'One fewer',
  oneMore: 'One more',
  each: '{amount} each',
  rounding: ' · person 1 pays {amount} (rounding)',
  person: 'Person {n}',
  guest: 'Guest {n}',
  guestShort: 'G{n}',
});
