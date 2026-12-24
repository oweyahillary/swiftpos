/**
 * server.screen.recs — the Analytics page's "Do this next" cards, as the cloud writes them (apps/server/src/lib/
 * analyticsRules.ts, one rule per card: its title, why and the assumption its estimate rests on), and the parts a card's
 * sentence is built from. The cloud makes its English from these (./say.ts inEnglish) and sends each card's phrases
 * beside it (`say: { title, why, assumption }`), so the dashboard says the card in its own language.
 *
 * Values: names and amounts as the cloud writes them ("KES 1,200", "35%", "140"); `{days}`, `{orders}` … the counted
 * words of ./common.ts; `{count}` a number that picks the plural form. Never a price rise, never "till".
 */
import { defineWords } from '../../define';

export const SCREEN_RECS_WORDS = defineWords('server.screen.recs', {
  // ── parts of a sentence ──
  namePct: '{name} ({pct})',
  nameQty: '{name} ({qty})',
  nameMoney: '{name} {money}',
  // ── feature a high-margin item (promote) ──
  'promote.titlePart': 'Feature {name} at {part}',
  'promote.title': 'Have staff suggest {name}',
  'promote.why': 'It leaves {each} each — {more} more than your average — but only {qty} sold in {days}.',
  'promote.whyPart': 'It leaves {each} each — {more} more than your average — but only {qty} sold in {days}, {share} of them at {part}.',
  'promote.assumption': 'If featuring it lifts its sales by {pct}% (about {from} → {to} a month) at today\'s margin.',
  // ── rework or drop the slow, low-margin items (rework) ──
  'rework.titleOne': 'Rework or drop {name}',
  'rework.title': { other: 'Rework or drop {count} slow items' },
  'rework.whyOne': '{names} sell little and earn little: {qty} sold in {days}, about {money} a month left after cost.',
  'rework.why': '{names} sell little and earn little: {qty} sold in {days}, about {money} a month left after cost between them.',
  'rework.assumptionFood': 'No KES estimate: a shorter menu saves prep, stock and waste, and points customers to your best items.',
  'rework.assumptionShop': 'No KES estimate: a shorter list frees shelf space and money tied up in stock, and points customers to your best items.',
  // ── an extra cashier in the rush (staffing) ──
  'staffing.title': 'Put an extra cashier on {slot}',
  'staffing.why': 'You take {share} of all your sales in those three hours ({money}, {orders} in {days}).',
  'staffing.whyItems': 'You take {share} of all your sales in those three hours ({money}, {orders} in {days}) — most bought then: {items}; have them ready.',
  'staffing.assumption': 'If quicker service there adds {pct}% to those hours\' sales.',
  // ── a happy-hour offer in the quietest hours (quiet) ──
  'quiet.title': 'Try a happy-hour offer on {slot}',
  'quiet.why': 'It is your quietest time: {money} in {days}, against {typical} for a typical two hours.',
  'quiet.assumption': 'If an offer fills a quarter of the gap to a typical two hours (sales, before the offer\'s cost).',
  // ── a cashier's voids or discounts (leak — a warning) ──
  'leak.titleVoids': 'Check {name}\'s voids',
  'leak.titleDiscounts': 'Check {name}\'s discounts',
  'leak.voids': { one: '{count} void ({money}) in {days}', other: '{count} voids ({money}) in {days}' },
  'leak.discounts': { one: '{count} discount ({money}) in {days}', other: '{count} discounts ({money}) in {days}' },
  'leak.whyVoids': '{events} — {times} the branch median rate. Worth a look; a void before payment is not always a loss.',
  'leak.whyVoidsNone': '{events}, while the typical cashier had none. Worth a look; a void before payment is not always a loss.',
  'leak.whyDiscounts': '{events} — {times} the branch median rate. Worth a look; some discounts are offers you approved.',
  'leak.whyDiscountsNone': '{events}, while the typical cashier had none. Worth a look; some discounts are offers you approved.',
  'leak.assumption': 'A warning to look into, not money lost — no KES estimate.',
  // ── day closes short (day_close) ──
  'dayClose.title': 'Check why the day closes came up short',
  'dayClose.why': 'The cash counted at day close was {money} short in all, on {days} of {total}.',
  'dayClose.assumption': 'If the shortfall stops (part of it may be counting mistakes rather than loss).',
  // ── old credit (credit) ──
  'credit.title': 'Chase {money} owed for over 60 days',
  'credit.why': '{names} — owed for more than two months.',
  'credit.assumption': 'Money already owed to you — counted once, if it is paid.',
  // ── items with no cost (cost) ──
  'cost.titleOne': 'Set a cost for {name}',
  'cost.title': { other: 'Set a cost for {name} and {count} more' },
  'cost.why': '{names} sold {money} in {days} with no cost or recipe set, so the margin is unknown.',
  'cost.assumption': 'No KES estimate: with a cost set, every margin on this page is complete.',
  // ── stock up for a busy weekday (stock_up) ──
  'stockUp.titleOne': 'Stock up for {day}: {qty} {name}',
  'stockUp.title': { other: 'Stock up for {day}: {name} and {count} more' },
  'stockUp.lineFirst': 'you sell about {qty} {name} (vs {avg} on an average day)',
  'stockUp.line': '{qty} {name} (vs {avg})',
  'stockUp.why': '{days}: {lines}.',
  'stockUp.assumption': { other: 'The average {day} in this period ({count} of them), plus 10% so a busier one does not run you out, rounded up.' },
  // ── running low before a busy day (stock_low) ──
  'low.title': 'Order about {qty} more {name}',
  'low.titleToday': 'Order about {qty} more {name} today',
  'low.titleBefore': 'Order about {qty} more {name} before {day}',
  'low.have': 'You have {qty} {name}',
  'low.why': '{have}; you usually sell about {qty} today and tomorrow.',
  'low.whyToday': '{have}; a normal {day} (today) sells about {qty}.',
  'low.whyBefore': '{have}; a normal {day} sells about {qty}, and from today to the end of {day} about {total}.',
  'low.assumption': 'Your stock level as the cloud has it now, against the average of each weekday in this period, plus 10%. {cur} = the units you would be short × what it sells for on average (sales at risk, not profit).',
  // ── slow sellers (slow) ──
  'slow.titleOne': 'Stock less of {name}',
  'slow.title': { other: 'Stock less of {count} slow sellers' },
  'slow.whyOne': '{items} sold in {days} — under {max} a week. Consider stocking less, or dropping it.',
  'slow.why': '{items} sold in {days} — under {max} a week each. Consider stocking less, or dropping them.',
  'slow.assumption': 'No KES estimate: less of a slow item on the shelf ties up less money and leaves less to spoil or expire.',
  // ── runs out at the current rate (stock_out) ──
  'out.titleGone': '{name} has run out — order now',
  'out.title': '{name} runs out in {left} at your current rate — order now',
  'out.left': { one: 'about {count} day', other: 'about {count} days' },
  'out.why': 'You have {qty}{unit} left and use about {perDay} a day ({used} in {days}).',
  'out.whyWasted': 'You have {qty}{unit} left and use about {perDay} a day ({used} in {days}, {wasted} of it thrown away).',
  'out.assumption': 'At this period\'s average use a day (sales and wastage), with the stock level as the cloud has it now; a week\'s worth is 7 days of use plus 10%, rounded up.',
  // ── thrown away (wastage) ──
  'waste.title': 'You throw away {pct} of your {name} — order less at a time or check how it is stored',
  'waste.why': '{wasted}{unit} of the {used} used in {days} went to wastage.',
  'waste.whyAlso': '{wasted}{unit} of the {used} used in {days} went to wastage. Also high: {others}.',
  'waste.assumption': 'From the wastage your staff wrote off; no KES estimate — less waste means less to buy.',
  // ── regulars gone quiet (lapsed) ──
  'lapsed.titleOne': '{name}, a regular, has not been back in {days} — call or message them',
  'lapsed.title': { other: '{count} regulars have not been back in over {weeks} — call or message them' },
  'lapsed.name': '{name} (usually every {gap} days, last came {since} days ago)',
  'lapsed.why': '{names}.',
  'lapsed.assumption': 'A regular: at least {visits} visits in the last 90 days, about every two weeks or more often; gone quiet: no visit for twice their usual gap and at least two weeks. No KES estimate.',
  // ── the cost of sales rose (food_cost) ──
  'foodCost.titleFood': 'Your food cost rose from {from} to {to} — check the biggest movers',
  'foodCost.titleShop': 'Your cost of sales rose from {from} to {to} — check the biggest movers',
  'foodCost.whyFood': 'The biggest movers are {names}: they took a bigger share of what you spend on food. Check their portions and what you pay for them.',
  'foodCost.whyShop': 'The biggest movers are {names}: they took a bigger share of what your stock costs. Check what you pay for them.',
  'foodCost.whyFoodNone': 'Check the portions of your best sellers and what you pay for them.',
  'foodCost.whyShopNone': 'Check what you pay for your best sellers.',
  'foodCost.assumptionFood': 'If your food cost goes back to {pct} of what these items sell for. Both periods use today\'s costs, so the change comes from what sold and what it sold for; cost rises show on the Costs tab.',
  'foodCost.assumptionShop': 'If your cost of sales goes back to {pct} of what these items sell for. Both periods use today\'s costs, so the change comes from what sold and what it sold for; cost rises show on the Costs tab.',
  // ── a thin margin (thin_margin) ──
  'thin.titleIngredient': '{name} earns {pct} — check the portion or the {ingredient} cost',
  'thin.title': '{name} earns {pct} — check the portion or what goes into it',
  'thin.why': 'Of every {price} it sells for, {left} is left after its cost ({qty} sold in {days}).',
  'thin.whyAlso': 'Of every {price} it sells for, {left} is left after its cost ({qty} sold in {days}). Also thin: {others}.',
  'thin.assumption': 'No KES estimate: what it earns = what it sells for less the cost of one serving (its own cost, else the recipe).',
  // ── an ingredient's cost rose (cost_rise) ──
  'rise.title': 'Compare suppliers for {name}: its cost rose {pct}',
  'rise.whyOne': '{name} went from {from} to {to} this period; {names} now costs more to make.',
  'rise.why': '{name} went from {from} to {to} this period; {names} now cost more to make.',
  'rise.whyUnitOne': '{name} went from {from} to {to} a {unit} this period; {names} now costs more to make.',
  'rise.whyUnit': '{name} went from {from} to {to} a {unit} this period; {names} now cost more to make.',
  'rise.assumption': 'If you find it at the old cost again: the extra cost of one serving × what you sell a month.',
  // ── what sells together (together) ──
  'together.why': '{sentence}. {action}',
  'together.assumption': { one: 'Based on what customers already bought together in the period ({count} order); nothing here is an estimate.', other: 'Based on what customers already bought together in the period ({count} orders); nothing here is an estimate.' },
  // ── a move into the branch in view replaces its run-out card ──
  'moveNote': '{why} If {from} cannot spare enough, order the rest.',
});
