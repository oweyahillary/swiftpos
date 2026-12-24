/**
 * server.errors.approvals — a manager's PIN asked for on the spot: a void or refund, a sale on account, a pay-out, a
 * kitchen void (routes/orders.ts, lib/confirmerLookup.ts, lib/payoutApproval.ts, lib/pinAttempts.ts, routes/staff.ts).
 * Keys and English as in ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_APPROVAL_WORDS = defineWords('server.errors.approvals', {
  'SELF_APPROVAL': 'Someone else must approve this - enter the PIN of another manager (or the owner).',
  'INVALID_CONFIRMER_PIN': 'That PIN was not recognised. Enter the PIN of a manager (or the owner) on duty.',
  'INVALID_APPROVER_PIN': 'That PIN was not recognised. Enter the PIN of a manager (or the owner) on duty.',
  'PAYOUT_APPROVAL_REQUIRED': 'A manager must approve this — enter a manager’s PIN.',
  'KITCHEN_VOID_APPROVAL_REQUIRED': 'A manager must approve this — enter a manager’s PIN.',
  'CREDIT_APPROVAL_REQUIRED': "A sale on account needs a manager's approval — enter their PIN.",
  'CREDIT_APPROVAL_REQUIRED.chosen': 'A sale on account needs the approval of someone the owner chose — enter their PIN.',
  'NO_OVERRIDE_CONFIGURED': 'Nobody at this branch can approve this yet. The owner or a manager gives someone who may approve a PIN in Staff.',
  'NO_OVERRIDE_CONFIGURED.credit': 'Nobody at this branch may approve sales on account yet. The owner chooses who in Settings › Credit approvals.',
  'NOT_AN_APPROVER': 'The person who approved this may not approve voids or refunds.',
  'PIN_LOCKED': 'Too many wrong PINs — PIN entry is paused for 15 minutes.',
  'APPROVAL_PIN_OFF': 'Separate approval PINs are off for this business — managers approve with their sign-in PIN. The owner turns them on in Settings › Business › POS options.',
});
