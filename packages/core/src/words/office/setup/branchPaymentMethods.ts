/** office.setup.branchPayments — the payment-method switches (Settings › Business › Payments, and a branch). English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_BRANCH_PAYMENTS_WORDS = defineWords('office.setup.branchPayments', {
  webOnly: 'web POS only',
  businessTitle: 'Payment methods the business takes',
  title: 'Payment methods',
  businessHelp: 'Every branch takes these unless it chooses its own (Settings › Business › Branches › a branch).',
  chosenHere: 'Chosen for this branch',
  usingDefault: 'Using the default — switch any method to choose for this branch',
  backToDefault: 'Back to the default',
  money: 'Money',
  deliveryApps: 'Delivery apps',
  oldSales: 'Old sales paid by a method switched off still show in history and reports.',
});
