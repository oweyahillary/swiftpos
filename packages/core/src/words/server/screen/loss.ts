/**
 * server.screen.loss — the Watch list's kinds of alert, as the owner reads them on the settings page and on each alert
 * (apps/server/src/lib/lossAlertRules.ts kindLabel, lossNeedsData): the kind's name and its hint, in the business's own
 * words (a restaurant's orders and staff, a car park's tickets and attendants, a petrol station's attendants, a shop's
 * cashiers), and what the data does not record yet. The cloud makes its English from these; the screen finds the words
 * (./say.ts sayScreenText), so the routes send them as before.
 *
 * Each alert's own sentence (who, how many, when) is written by the cloud's job and stays English (the alert rows store
 * the words; docs/multilingual/PHASE5-AGENT-BRIEF.md part A owns the job).
 */
import { defineWords, inEnglish, type WordOf } from '../../define';
import { businessTypeOf, isFoodService } from '../../../businessTerms';

export const SCREEN_LOSS_WORDS = defineWords('server.screen.loss', {
  // ── a kind's name ──
  'paid_voids.food': 'Orders voided after payment',
  'paid_voids.parking': 'Tickets voided after payment',
  'paid_voids.petrol': 'Sales voided after payment',
  'paid_voids.shop': 'Sales voided after payment',
  'many_voids': 'Many voids by one person',
  'many_refunds': 'Many refunds by one person',
  'big_discounts': 'Big discounts',
  'frequent_discounts': 'Frequent discounts',
  'free_sales.food': 'Comps (orders at no charge)',
  'free_sales.parking': 'Tickets at no charge',
  'free_sales.petrol': 'Sales at no charge',
  'free_sales.shop': 'Sales at no charge',
  'cash_short': 'Cash short or over',
  'price_below_list': 'Priced below the list',
  'kitchen_removed': 'Items taken back from the kitchen',
  'parking_no_charge': 'Vehicles let out with no charge',
  // ── its hint ──
  'paid_voids.hint.food': 'A staff member voids orders that were already paid.',
  'paid_voids.hint.parking': 'An attendant voids tickets that were already paid.',
  'paid_voids.hint.petrol': 'An attendant voids sales that were already paid.',
  'paid_voids.hint.shop': 'A cashier voids sales that were already paid.',
  'many_voids.hint.food': 'More voids than the other staff at the branch.',
  'many_voids.hint.parking': 'More voids than the other attendants at the branch.',
  'many_voids.hint.petrol': 'More voids than the other attendants at the branch.',
  'many_voids.hint.shop': 'More voids than the other cashiers at the branch.',
  'many_refunds.hint.food': 'More refunds than the other staff at the branch.',
  'many_refunds.hint.parking': 'More refunds than the other attendants at the branch.',
  'many_refunds.hint.petrol': 'More refunds than the other attendants at the branch.',
  'many_refunds.hint.shop': 'More refunds than the other cashiers at the branch.',
  'big_discounts.hint': 'Discounts typed in at the POS above the percentage or the amount.',
  'frequent_discounts.hint.food': 'More discounts typed in than the other staff.',
  'frequent_discounts.hint.parking': 'More discounts typed in than the other attendants.',
  'frequent_discounts.hint.petrol': 'More discounts typed in than the other attendants.',
  'frequent_discounts.hint.shop': 'More discounts typed in than the other cashiers.',
  'free_sales.hint.food': 'An order discounted to nothing.',
  'free_sales.hint.parking': 'A ticket discounted to nothing.',
  'free_sales.hint.petrol': 'A sale discounted to nothing.',
  'free_sales.hint.shop': 'A sale discounted to nothing.',
  'cash_short.hint': 'A drawer counted short or over at the manager\'s confirm, a drawer short again and again, or a day closed short or over.',
  'price_below_list.hint.food': 'Orders rung up below the price list — often an old price on the POS.',
  'price_below_list.hint.parking': 'Tickets rung up below the price list — often an old price on the POS.',
  'price_below_list.hint.petrol': 'Sales rung up below the price list — often an old price on the POS.',
  'price_below_list.hint.shop': 'Sales rung up below the price list — often an old price on the POS.',
  'kitchen_removed.hint': 'Items removed after they were sent to the kitchen.',
  'parking_no_charge.hint': 'Parking sessions voided — the vehicle left without paying.',
  // ── what the data does not record yet ──
  needsNoSale: 'A drawer opened with no sale — the POS does not record a "no sale" opening.',
  needsHours: 'Sales outside opening hours — no opening hours are stored.',
  needsReceipt: 'A void after the receipt printed — receipt prints are not recorded.',
  needsTable: 'A table closed with no payment — the POS does not record it apart from a credit or room-charge sale.',
  needsBasket: 'An item removed from the basket before payment — only whole voided sales are recorded.',
  needsMeters: 'Fuel sold against the pump meters — no meter readings are recorded.',
  needsParking: 'Who let a vehicle out with no charge — a parking session does not record who closed it.',
  needsRefund: 'A refund with no original sale — not possible: every refund is recorded on its sale.',
});

type LossWord = WordOf<typeof SCREEN_LOSS_WORDS>;
/** Whose words a kind is said in: a restaurant or café's, a car park's, a petrol station's, anyone else's. */
export type LossGroup = 'food' | 'parking' | 'petrol' | 'shop';

export function lossGroup(rawType: string | null | undefined): LossGroup {
  if (isFoodService(rawType)) return 'food';
  const t = businessTypeOf(rawType);
  return t === 'parking' ? 'parking' : t === 'petrol_station' ? 'petrol' : 'shop';
}

const has = (k: string): k is LossWord => Object.prototype.hasOwnProperty.call(SCREEN_LOSS_WORDS.en, k);

/** A kind's two keys at this business: its name and its hint (the group's own, else the one for everyone). */
export function lossKindKeys(kind: string, rawType: string | null | undefined): { label: LossWord; hint: LossWord } | null {
  const g = lossGroup(rawType);
  const label = has(`${kind}.${g}`) ? `${kind}.${g}` : kind;
  const hint = has(`${kind}.hint.${g}`) ? `${kind}.hint.${g}` : `${kind}.hint`;
  return has(label) && has(hint) ? { label, hint } : null;
}

/** What the data does not record, at this business — the keys, in the order the settings page lists them. */
export function lossNeedsKeys(rawType: string | null | undefined): LossWord[] {
  const g = lossGroup(rawType);
  const out: LossWord[] = ['needsNoSale', 'needsHours', 'needsReceipt'];
  if (g === 'food') out.push('needsTable');
  if (g !== 'food' && g !== 'parking') out.push('needsBasket');
  if (g === 'petrol') out.push('needsMeters');
  if (g === 'parking') out.push('needsParking');
  out.push('needsRefund');
  return out;
}

/** The English (the cloud's, and a test's). */
export const lossEnglish = inEnglish(SCREEN_LOSS_WORDS);
