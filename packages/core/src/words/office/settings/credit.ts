/** office.settings.credit — Settings › Business › Credit approvals (web CreditApproversTab): who approves sales on account, per branch. Staff, role and branch names stay as typed. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_CREDIT_WORDS = defineWords('office.settings.credit', {
  title: 'Who approves credit sales',
  // lib/creditApprovers.ts approvalSummary, as words
  summaryOff: "Off — anyone with the credit permission approves a sale on account, within the customer's limit.",
  summaryOn: "On — every sale on account needs one of the people below (or you). The customer's limit still applies.",
  summaryNobody: 'On — nobody is chosen yet, so only you can approve a sale on account.',
  limitNote: "You set every customer's credit limit yourself (Customers › a customer). Approvers say yes to a sale on account — they never change a limit.",
  switchLabel: 'Approval of credit sales',
  chosenN: '{count} chosen',
  onlyYou: 'Only you',
  nobodyHere: 'Nobody works at this branch yet.',
  savedNote: 'Saved. The points of sale take it with their next customer list (within a minute online).',
  couldNotLoad: 'Could not load the setting',
  ownerOnly: 'Only the owner chooses who approves credit sales.',
  couldNotSave: 'Could not save',
});
