/**
 * server.errors.credit — sales on account and credit limits (routes/credit.ts, lib/branchCredit.ts,
 * lib/creditApprovers.ts, lib/creditConfirm.ts, routes/pos.ts). Keys and English as in ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_CREDIT_WORDS = defineWords('server.errors.credit', {
  'CREDIT_OFF_AT_BRANCH': 'This branch does not sell on account. The owner turns credit on for a branch in Credit settings.',
  'OVER_CREDIT_CEILING': 'Only the owner sets a credit limit above {max} (the owner\'s maximum).',
  'CREDIT_LIMIT_LOCKED': 'The owner locked this customer\'s credit limit — only the owner changes it.',
  'PARTNERS_DO_NOT_DECIDE': 'Only the owner decides credit at a branch (the owner can let partners decide at their own branches).',
  'NOT_YOUR_BRANCH.credit': 'You can only decide credit at your own branches.',
  'OWNER_SETS_LIMITS': 'Only the owner or a manager sets credit limits.',
  'OWNER_ONLY.approvers': 'Only the owner chooses who approves credit sales.',
  'OWNER_ONLY.creditMax': 'Only the owner sets the credit maximum and who decides credit at a branch.',
  'OWNER_LOCKS': 'Only the owner locks a credit limit.',
  'PICK_ONE_BRANCH.credit': 'Pick one of your branches to set a credit limit (not "All my branches").',
  'PERSON_ONLY.credit': 'A credit limit is set by a person, signed in.',
  'NOT_A_CHOSEN_APPROVER': 'Only the people the owner chose to approve credit sales at this branch (or the owner) confirm or dispute them.',
  'NOT_A_CREDIT_APPROVER': 'The person who decided this may not confirm sales on account.',
  'CREDIT_SALE_NOT_FOUND': 'That sale on account was not found.',
  'REASON_REQUIRED.dispute': 'Say why it is disputed.',
  'ALREADY_DECIDED': 'That sale was already {state} — only the owner can change it now.',
  'ALREADY_DECIDED.now': 'Someone else decided it just now — refresh.',
  'OTHER_BRANCH.credit': "That sale is another branch's.",
  'NO_CUSTOMER_ACCESS': 'Your role does not see customers on account.',
  'CUSTOMER_NOT_FOUND': 'Customer not found',
  'BAD_AMOUNT.creditPayment': 'amount must be a positive number',
  'REASON_REQUIRED.adjust': 'A reason (notes) is required for an adjustment',
});
