/**
 * server.screen.together — what to do about two items bought together, in the business's own way of selling (A575,
 * packages/core/src/analyticsTerms.ts togetherAdvice): a restaurant or café makes a combo, a shop puts them on the same
 * shelf, a petrol station offers the shop item at the pumps. `{a}`: what customers come for; `{b}`: what they add.
 *
 * Its own small list (not ./analytics.ts): analyticsTerms.ts, which every app loads, makes its English from it.
 */
import { defineWords } from '../../define';
import { phrasesOf, type Phrase } from './phrase';

export const SCREEN_TOGETHER_WORDS = defineWords('server.screen.together', {
  // a restaurant, café or bar
  foodTitle: 'Offer {b} with {a}',
  foodAction: 'Make them a combo, or remind cashiers and waiters to offer {b} with every {a}.',
  foodShort: 'Offer together or as a combo',
  // a petrol station: fuel with a shop item
  pumpsTitle: 'Offer {shop} at the pumps',
  pumpsAction: 'Customers who buy {fuel} often take {shop}: keep some at the pump island and have attendants offer it with every fill-up.',
  pumpsShort: 'Offer at the pumps',
  // a petrol station: two shop items
  forecourtTitle: 'Put {b} next to {a}',
  forecourtAction: 'Place them together in the forecourt shop or near the POS, and remind cashiers to offer {b} with {a}.',
  forecourtShort: 'Side by side in the shop',
  // a shop or minimart
  shelfTitle: 'Put {b} next to {a}',
  shelfAction: 'Place them on the same shelf or near the POS, keep both in stock together, and remind cashiers to offer {b} with {a}.',
  shelfShort: 'Same shelf or near the POS',
  // any other business
  otherTitle: 'Offer {b} with {a}',
  otherAction: 'Show them together, keep both in stock, and remind cashiers to offer {b} to whoever takes {a}.',
  otherShort: 'Offer together',
});

export type TogetherWay = 'food' | 'pumps' | 'forecourt' | 'shelf' | 'other';
export interface TogetherAdvicePhrases { title: Phrase; action: Phrase; short: Phrase }

const p = phrasesOf(SCREEN_TOGETHER_WORDS);

/** The advice for one way of selling, as phrases (a, b: the two items' names; fuel/shop for the pumps). */
export function togetherPhrases(way: TogetherWay, v: { a: string; b: string; fuel?: string; shop?: string }): TogetherAdvicePhrases {
  const vals: Record<string, string> = way === 'pumps' ? { fuel: v.fuel ?? v.a, shop: v.shop ?? v.b } : { a: v.a, b: v.b };
  return { title: p(`${way}Title` as const, vals), action: p(`${way}Action` as const, vals), short: p(`${way}Short` as const) };
}
