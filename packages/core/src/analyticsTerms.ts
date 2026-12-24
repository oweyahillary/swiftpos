/**
 * analyticsTerms.ts — A575: Analytics in each business type's own words, and what to do about two products bought
 * together ("What sells together") in the business's own way of selling. Built on businessTerms.ts (A573), beside it.
 *
 * Kept apart from businessTerms.ts so the till (which has no Analytics) does not carry these words in its first screen.
 * Imports businessTerms.ts and the advice's own small word list (words/server/screen/together.ts). One module in packages/core (@zaptill/core/analyticsTerms), used by the web dashboard
 * (the Analytics page) and the cloud (the cards).
 */
import { businessTypeOf, isFoodService } from './businessTerms';
import { inEnglish, type WordOf } from './words/define';
import type { Phrase } from './words/server/screen/phrase';
import { SCREEN_TOGETHER_WORDS, togetherPhrases, type TogetherAdvicePhrases } from './words/server/screen/together';

// ── Analytics in each business's own words ──────────────────────────────────────────────────────────────────────────
//
// A573 left Analytics for later ("Menu engineering", "items on your menu with no cost", "food cost", "kitchen items"). A
// shop reads "Product performance", "items you sell", "cost of sales"; a restaurant or café keeps its words. The tab's
// key stays 'menu' (the cloud's /menu-engineering, the tiles' hooks) — only what is shown changes.

export interface AnalyticsWords {
  /** The area of what each item earns: "Menu engineering" / "Product performance". */
  itemsArea: string;
  /** What that area tells you, in one line. */
  itemsTells: string;
  /** The scatter's title: "Menu engineering matrix" / "Product performance matrix". */
  matrix: string;
  /** "on your menu" / "you sell" — "items on your menu with no cost" / "items you sell with no cost". */
  onYourList: string;
  /** "Food cost" / "Cost of sales" — the cost of what sold ÷ what it sold for. */
  costOfSales: string;
  /** "the food bill" / "what your stock costs" — "a bigger share of the food bill". */
  costBill: string;
  /** "the cost of the food" / "the cost of the goods" — the margin tile. */
  costOf: string;
  /** "the cost of one serving" / "the cost of one item" — the margin's definition. */
  unitCost: string;
  /** "Check the portion or what goes into the top ones" / "Check what you pay for the top ones". */
  thinCheck: string;
  /** "kitchen items" / "items" — items removed after they were sent (a shop sends nothing to a kitchen). */
  removedItems: string;
  /** The voids note: "… plus kitchen items removed after they were sent" / "… plus items removed from a bill". */
  voidsNote: string;
}

export function analyticsWords(raw: string | null | undefined): AnalyticsWords {
  if (isFoodService(raw)) {
    return {
      itemsArea: 'Menu engineering',
      itemsTells: 'Which items earn you money and which only keep the kitchen busy: keep the Stars, check the recipe or portion of the Plowhorses, push the Puzzles, rework the Dogs.',
      matrix: 'Menu engineering matrix',
      onYourList: 'on your menu',
      costOfSales: 'Food cost',
      costBill: 'the food bill',
      costOf: 'the cost of the food',
      unitCost: 'the cost of one serving (the cost price, else the recipe)',
      thinCheck: 'Check the portion or what goes into the top ones',
      removedItems: 'kitchen items',
      voidsNote: 'Voids are voided orders plus kitchen items removed after they were sent.',
    };
  }
  return {
    itemsArea: 'Product performance',
    itemsTells: 'Which products earn you money and which only take up shelf space: keep the Stars in stock and in sight, check what you pay for the Plowhorses, put the Puzzles where customers see them, rethink the Dogs.',
    matrix: 'Product performance matrix',
    onYourList: 'you sell',
    costOfSales: 'Cost of sales',
    costBill: 'what your stock costs',
    costOf: 'the cost of the goods',
    unitCost: 'the cost of one item (its cost price)',
    thinCheck: 'Check what you pay for the top ones',
    removedItems: 'items removed',
    voidsNote: 'Voids are voided orders plus items removed from a bill after it was sent.',
  };
}

/**
 * A575: "What sells together" — what to DO about two products bought together, in the business's own way of selling.
 * Never a price: a restaurant or café pairs them (offer one with the other, or make them a combo), a shop puts them
 * side by side (the same shelf, near the till), a petrol station offers the shop item at the pump when one of them is
 * fuel, a car park or anything else offers them together. `a` is what customers come for, `b` what they add.
 */
export interface TogetherAdvice {
  /** verb first: "Offer Soda 500ml with Chicken Wrap" / "Put Soda 500ml next to Bread" */
  title: string;
  /** what to do, one or two sentences */
  action: string;
  /** the short version for a table row: "Offer as a combo" / "Same shelf or near the till" */
  short: string;
}

/**
 * Which way of selling, and the two names as its sentences take them (multilingual phase 5: the words in
 * words/server/screen/together.ts; the cloud sends these phrases beside its English, the dashboard says them).
 */
export function togetherAdvicePhrases(raw: string | null | undefined, a: { name: string; fuel?: boolean }, b: { name: string; fuel?: boolean }): TogetherAdvicePhrases {
  const t = businessTypeOf(raw);
  if (isFoodService(raw)) return togetherPhrases('food', { a: a.name, b: b.name });
  if (t === 'petrol_station') {
    if (a.fuel || b.fuel) {
      const shop = a.fuel ? b : a; const fuel = a.fuel ? a : b;
      return togetherPhrases('pumps', { a: a.name, b: b.name, fuel: fuel.name, shop: shop.name });
    }
    return togetherPhrases('forecourt', { a: a.name, b: b.name });
  }
  if (t === 'retail' || t === 'minimart') return togetherPhrases('shelf', { a: a.name, b: b.name });
  return togetherPhrases('other', { a: a.name, b: b.name });
}

const togetherEnglish = inEnglish(SCREEN_TOGETHER_WORDS);
const english = (x: Phrase) => togetherEnglish(x.k.slice(SCREEN_TOGETHER_WORDS.ns.length + 1) as WordOf<typeof SCREEN_TOGETHER_WORDS>,
  x.v as Record<string, string> | undefined);

export function togetherAdvice(raw: string | null | undefined, a: { name: string; fuel?: boolean }, b: { name: string; fuel?: boolean }): TogetherAdvice {
  const p = togetherAdvicePhrases(raw, a, b);
  return { title: english(p.title), action: english(p.action), short: english(p.short) };
}
