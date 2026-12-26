/**
 * server.screen.lossMsg — each Watch-list alert's own sentence (who, how many, when, against whom), as the cloud's job
 * writes it (apps/server/src/lib/lossAlertRules.ts detectLossAlerts) and the owner and managers read it: on the Watch
 * list, in the bell, and in the daily email's "Worth a look" block. Multilingual phase 5 follow-up.
 *
 * The job stores the English (loss_alerts.message — what an older dashboard, the tests and the exports read) and, beside
 * it, the same sentence as a phrase (loss_alerts.message_phrase, migration 218: a key of this list and its values); the
 * English is MADE from the phrase (./say.ts inEnglish), so the two never say different things. A screen says the phrase
 * in its own language; no phrase (an alert written before 218) or a key it does not know: the stored English.
 *
 * Words by business type, as the English reads them: `.food` a restaurant or café (orders, staff), `.parking` a car park
 * (tickets, attendants), `.sale` anyone else (sales). Who rang it up when the name is not known: `someone.*` ("A cashier",
 * "A attendant" — the English exactly as it has always read). Values: `who`, `branch` — a name as typed or a phrase of
 * this list; `when`, `others` — phrases of this list; amounts already written ("KES 1,200"); `count` picks the plural.
 */
import { defineWords } from '../../define';

export const SCREEN_LOSS_MSG_WORDS = defineWords('server.screen.lossMsg', {
  // ── who, where, when, against whom ──
  'someone.food': 'A staff member',
  'someone.attendant': 'A attendant',
  'someone.cashier': 'A cashier',
  theBranch: 'the branch',
  whenToday: 'today',
  whenYesterday: 'yesterday',
  /** {date}: "21 Oct" (server.screen.common.date) */
  whenOn: 'on {date}',
  whenWeek: 'in the last {days} days',
  /** {range}: "0–1", or "0" when every other person had the same */
  others: '(others: {range})',
  othersNone: '(no one else worked at {branch} {when})',
  once: 'once',
  twice: 'twice',
  timesN: '{n} times',

  // ── voids and refunds, one person against the others ──
  'paidVoids.food': { one: '{who} voided {count} paid order {when} {others}. Worth a look.', other: '{who} voided {count} paid orders {when} {others}. Worth a look.' },
  'paidVoids.parking': { one: '{who} voided {count} paid ticket {when} {others}. Worth a look.', other: '{who} voided {count} paid tickets {when} {others}. Worth a look.' },
  'paidVoids.sale': { one: '{who} voided {count} paid sale {when} {others}. Worth a look.', other: '{who} voided {count} paid sales {when} {others}. Worth a look.' },
  'voids.food': { one: '{who} voided {count} order {when} {others}. Worth a look.', other: '{who} voided {count} orders {when} {others}. Worth a look.' },
  'voids.parking': { one: '{who} voided {count} ticket {when} {others}. Worth a look.', other: '{who} voided {count} tickets {when} {others}. Worth a look.' },
  'voids.sale': { one: '{who} voided {count} sale {when} {others}. Worth a look.', other: '{who} voided {count} sales {when} {others}. Worth a look.' },
  'refunds.food': { one: '{who} refunded {count} order {when} {others}. Worth a look.', other: '{who} refunded {count} orders {when} {others}. Worth a look.' },
  'refunds.parking': { one: '{who} refunded {count} ticket {when} {others}. Worth a look.', other: '{who} refunded {count} tickets {when} {others}. Worth a look.' },
  'refunds.sale': { one: '{who} refunded {count} sale {when} {others}. Worth a look.', other: '{who} refunded {count} sales {when} {others}. Worth a look.' },

  // ── discounts and sales at no charge ──
  /** {pct}: the owner's percentage; {amount}: the owner's amount; {largest}: the largest one given */
  bigDiscounts: {
    one: '{who} gave {count} discount of {pct}% or {amount} or more {when} (largest {largest}). Worth a look.',
    other: '{who} gave {count} discounts of {pct}% or {amount} or more {when} (largest {largest}). Worth a look.',
  },
  frequentDiscounts: { one: '{who} typed in {count} discount {when} {others}. Worth a look.', other: '{who} typed in {count} discounts {when} {others}. Worth a look.' },
  'freeSales.food': '{who} rang up {n} comps (orders at no charge) {when}. Worth a look.',
  'freeSales.parking': '{who} rang up {n} tickets at no charge {when}. Worth a look.',
  'freeSales.sale': '{who} rang up {n} sales at no charge {when}. Worth a look.',
  'belowList.food': {
    one: '{count} of {who}\'s orders was priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
    other: '{count} of {who}\'s orders were priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
  },
  'belowList.parking': {
    one: '{count} of {who}\'s tickets was priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
    other: '{count} of {who}\'s tickets were priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
  },
  'belowList.sale': {
    one: '{count} of {who}\'s sales was priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
    other: '{count} of {who}\'s sales were priced below the price list {when} ({amount} below in all). Often an old price on the POS — worth a look.',
  },

  // ── the kitchen (restaurants and cafés) ──
  kitchen: {
    one: '{who} took {count} item off orders after they went to the kitchen {when} {others}. Worth a look.',
    other: '{who} took {count} items off orders after they went to the kitchen {when} {others}. Worth a look.',
  },
  /** {made}: how many of them were already made */
  kitchenMade: {
    one: '{who} took {count} item off orders after they went to the kitchen {when} {others}, {made} already made. Worth a look.',
    other: '{who} took {count} items off orders after they went to the kitchen {when} {others}, {made} already made. Worth a look.',
  },

  // ── cash ("drawer"; a petrol station's attendants hold "cash") ──
  'countedShort.drawer': '{who}\'s drawer at {branch} was counted {amount} short {when}. Worth a look.',
  'countedShort.cash': '{who}\'s cash at {branch} was counted {amount} short {when}. Worth a look.',
  'countedOver.drawer': '{who}\'s drawer at {branch} was counted {amount} over {when}. Worth a look.',
  'countedOver.cash': '{who}\'s cash at {branch} was counted {amount} over {when}. Worth a look.',
  /** {times}: once / twice / "3 times" */
  'shortAgain.drawer': '{who}\'s drawer at {branch} was short {times} in the last {days} days ({amount} in all). Worth a look.',
  'shortAgain.cash': '{who}\'s cash at {branch} was short {times} in the last {days} days ({amount} in all). Worth a look.',
  dayShort: 'The day at {branch} closed {amount} short {when}. Worth a look.',
  dayOver: 'The day at {branch} closed {amount} over {when}. Worth a look.',

  // ── a car park's vehicles let out with no charge ──
  parking: {
    one: '{count} parked vehicle at {branch} left with no charge {when}. Worth a look.',
    other: '{count} parked vehicles at {branch} left with no charge {when}. Worth a look.',
  },
  /** {usual}: the branch's other days, "0–2" */
  parkingUsual: {
    one: '{count} parked vehicle at {branch} left with no charge {when} (usual: {usual} a day). Worth a look.',
    other: '{count} parked vehicles at {branch} left with no charge {when} (usual: {usual} a day). Worth a look.',
  },

  // ── the bell's title ──
  /** {kind}: the kind's name mid-sentence (server.screen.loss) */
  title: 'Worth a look: {kind}',
});
