/**
 * creditSay — the credit screens' words that the dashboard's credit rules (apps/dashboard/src/lib/creditLimit.ts,
 * lib/creditApprovers.ts) give in English, said in the screen's language (multilingual phase 4). The rules there stay
 * as they are (their tests and the web POS read the English); these say the same thing through PEOPLE_CREDIT_WORDS.
 */
import type { Say } from '../../define';
import { PEOPLE_CREDIT_WORDS } from './credit';

type CreditSay = Say<(typeof PEOPLE_CREDIT_WORDS)['en']>;
type Fmt = (n: number) => string;

/** A refused typed limit (limitFromInput's error) → its words; anything else as it came. */
export function sayLimitError(error: string, say: CreditSay): string {
  if (error === 'Enter a credit limit.') return say('enterLimit');
  if (error === 'The credit limit must be a number.') return say('limitNumber');
  if (error === 'The credit limit cannot be below 0.') return say('limitNotNegative');
  return error;
}

/** The line shown instead of the limit box (limitLineFor) → its words. */
export function sayLimitLine(line: string, say: CreditSay): string {
  if (line === 'Only the owner or a manager sets credit limits.') return say('ownerSetsLimits');
  if (line === 'Pick one of your branches at the top of the page to set a credit limit.') return say('pickOneBranch');
  return line;
}

/** A customer in the Give credit picker: whether they already buy on account (candidateNote). */
export function sayCandidateNote(c: { credit_limit: number; credit_balance: number }, fmt: Fmt, say: CreditSay): string {
  if (Number(c.credit_limit) > 0) return say('noteHasLimit', { amount: fmt(Number(c.credit_limit)) });
  if (Number(c.credit_balance) > 0) return say('noteOwes', { amount: fmt(Number(c.credit_balance)) });
  return say('noteNone');
}

/** The Credit history panel: a limit change in words (limitChangeWords). */
export function sayLimitChange(c: { action: string; from: number; to: number }, fmt: Fmt, say: CreditSay): string {
  if (c.action === 'granted') return say('gaveLimit', { amount: fmt(c.to) });
  if (c.action === 'removed' || c.to === 0) return say('removedLimit', { amount: fmt(c.from) });
  return say('changedLimit', { from: fmt(c.from), to: fmt(c.to) });
}

/** The Credit history panel: who approved a sale on account (approvalWords). */
export function sayApproval(s: { approved_by_name: string | null; decided_by_name: string | null; state: string }, say: CreditSay): string {
  if (s.approved_by_name) return say('approvedBy', { name: s.approved_by_name });
  if (s.state === 'awaiting') return say('waitingManager');
  if (s.state === 'disputed') return s.decided_by_name ? say('disputedByName', { name: s.decided_by_name }) : say('disputed');
  return s.decided_by_name ? say('confirmedBy', { name: s.decided_by_name }) : say('confirmedPlain');
}
