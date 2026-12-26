/**
 * branchStock.ts — A564: the rules of the Other branches page — the till and the web (pure, so the tests run them).
 *
 * Owner, 2026-10-22: a request carries the quantity the requester TYPES — a form may open with it blank (A565's analytics
 * links), so a blank one is never sent; the sending manager may change the quantity when accepting (fewer or more than
 * asked) and both are shown to the requester: "asked 30 · sent 20".
 */

import { inEnglish, type Say } from '@zaptill/core/words/define';
import { CATALOGUE_BRANCHES_WORDS } from '@zaptill/core/words/office/catalogue/branches';

/** The screen's words (useWords(CATALOGUE_BRANCHES_WORDS)); English by default (a test, a log). */
export type BranchStockSay = Say<(typeof CATALOGUE_BRANCHES_WORDS)['en']>;
const ENGLISH = inEnglish(CATALOGUE_BRANCHES_WORDS);

/** Why this quantity cannot be asked for or sent, or null. Blank → "Enter how many". `held` caps a REQUEST only. */
export function quantityProblem(raw: string, held?: number | null, holder?: string, say: BranchStockSay = ENGLISH): string | null {
  const t = String(raw ?? '').trim();
  if (!t) return say('qtyEnter');
  const v = Number(t);
  if (!Number.isFinite(v) || v <= 0) return say('qtyAboveZero');
  if (held !== undefined && held !== null && v > Number(held)) return say('qtyHolds', { branch: holder ?? say('qtyThatBranch'), qty: Number(held) });
  return null;
}

/** "asked 30 · sent 20" once a request was sent with a changed quantity; "" otherwise. */
export function askedSent(r: { status: string; quantity: number; sent_quantity: number | null }, say: BranchStockSay = ENGLISH): string {
  if (r.status !== 'accepted' || r.sent_quantity === null || r.sent_quantity === undefined) return '';
  return Number(r.sent_quantity) === Number(r.quantity) ? '' : say('askedSentQty', { asked: Number(r.quantity), sent: Number(r.sent_quantity) });
}
