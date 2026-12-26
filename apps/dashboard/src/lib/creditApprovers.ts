/**
 * creditApprovers — A585: who approves sales on account (Settings › Business › Credit approvals), and the Credit history
 * panel's words. Owner, 2026-10-23: "credit limit — the owner for now; they can assign to branch manager for approval but
 * they set the limit". The cloud decides (GET / PUT /api/credit/approvers, the owner only); kept apart from React so the
 * tests run these as they are.
 *
 * Words: the screen passes its words (the credit screens' PEOPLE_CREDIT_WORDS, Settings' SETTINGS_CREDIT_WORDS), so each
 * line reads in its language; left out, the English (the tests read that).
 */
import { inEnglish, type Say } from '@zaptill/core/words/define';
import { PEOPLE_CREDIT_WORDS } from '@zaptill/core/words/office/people/credit';
import { SETTINGS_CREDIT_WORDS } from '@zaptill/core/words/office/settings/credit';
import type { CreditSay } from './creditLimit';

export type CreditSettingsSay = Say<(typeof SETTINGS_CREDIT_WORDS)['en']>;
const ENGLISH: CreditSay = inEnglish(PEOPLE_CREDIT_WORDS);
const ENGLISH_SETTINGS: CreditSettingsSay = inEnglish(SETTINGS_CREDIT_WORDS);

export interface ApprovalRule { on: boolean; branches: Record<string, string[]> }
export interface ApproverStaff { id: string; name: string; role: string | null; branch_ids: string[] }
export interface ApproversView { rule: ApprovalRule; branches: Array<{ id: string; name: string | null }>; staff: ApproverStaff[] }

// A585, owner change 2026-10-23 ("add the credit rights to the manager"): the owner or the built-in Manager role.
export const OWNER_SETS_LIMITS_LINE = ENGLISH('ownerSetsLimits');

/** The web POS manager screen: show the limit box to the Manager or General Manager role (A587) or the owner's role (the
 *  cloud decides: only the built-in Manager / General Manager roles and the real owner pass; anyone else is told so). */
export function limitBoxForRole(roleName: string | null | undefined): boolean {
  const r = String(roleName ?? '').trim().toLowerCase().replace(/[\s_]+/g, ' ');
  return r === 'manager' || r === 'general manager' || r === 'owner' || r === 'admin';
}

// A587 (owner, 2026-10-24: "Can a co-owner partner set credit limits? — yes for their selected branch"): on the dashboard
// the owner, or a partner with ONE of their branches picked (never "All my branches"). The cloud decides the same
// (lib/creditApprovers.ts maySetCreditLimits; PICK_ONE_BRANCH otherwise); customers are business-wide, the branch is recorded.
export const PICK_ONE_BRANCH_LINE = ENGLISH('pickOneBranch');

/** May the person on the dashboard give, change or remove a limit here? */
export function dashboardSetsLimits(x: { isOwner: boolean; isPartner: boolean; activeBranchId: string | null | undefined; allMine?: boolean }): boolean {
  if (x.isOwner && !x.isPartner) return true;
  return x.isPartner && !x.allMine && !!x.activeBranchId;
}

/** The line shown instead of the editor. */
export function limitLineFor(x: { isOwner: boolean; isPartner: boolean; activeBranchId: string | null | undefined; allMine?: boolean }, say: CreditSay = ENGLISH): string {
  return say(x.isPartner && !dashboardSetsLimits(x) ? 'pickOneBranch' : 'ownerSetsLimits');
}

/** The staff who may be picked for a branch: they work there (no branch assigned = every branch). */
export function staffForBranch(staff: readonly ApproverStaff[], branchId: string): ApproverStaff[] {
  return staff.filter((s) => !s.branch_ids.length || s.branch_ids.includes(branchId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Tick / untick a person at a branch (a new rule — never the one passed in). */
export function toggleApprover(rule: ApprovalRule, branchId: string, userId: string): ApprovalRule {
  const cur = rule.branches[branchId] ?? [];
  const next = cur.includes(userId) ? cur.filter((x) => x !== userId) : [...cur, userId];
  const branches = { ...rule.branches };
  if (next.length) branches[branchId] = next; else delete branches[branchId];
  return { on: rule.on, branches };
}

/** What the switch means, in one line. */
export function approvalSummary(rule: ApprovalRule, say: CreditSettingsSay = ENGLISH_SETTINGS): string {
  if (!rule.on) return say('summaryOff');
  const n = Object.values(rule.branches).reduce((t, ids) => t + ids.length, 0);
  return say(n ? 'summaryOn' : 'summaryNobody');
}

/** The Credit history panel: a limit change in words. */
export function limitChangeWords(c: { action: string; from: number; to: number }, fmt: (n: number) => string, say: CreditSay = ENGLISH): string {
  if (c.action === 'granted') return say('gaveLimit', { amount: fmt(c.to) });
  if (c.action === 'removed' || c.to === 0) return say('removedLimit', { amount: fmt(c.from) });
  return say('changedLimit', { from: fmt(c.from), to: fmt(c.to) });
}

/** The Credit history panel: who approved a sale on account. */
export function approvalWords(s: { approved_by_name: string | null; decided_by_name: string | null; state: string }, say: CreditSay = ENGLISH): string {
  if (s.approved_by_name) return say('approvedBy', { name: s.approved_by_name });
  if (s.state === 'awaiting') return say('waitingManager');
  if (s.state === 'disputed') return s.decided_by_name ? say('disputedByName', { name: s.decided_by_name }) : say('disputed');
  return s.decided_by_name ? say('confirmedBy', { name: s.decided_by_name }) : say('confirmedPlain');
}
