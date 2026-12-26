/** office.setup.desktopPayments — the desktop manager's Settings › Payment methods: this branch's switches
 *  (BranchPaymentMethodsPanel; "Money", "Delivery apps" and "web POS only" are office.setup.branchPayments') and the
 *  business's own methods (PaymentMethodsPanel). Built-in methods' names are the payment word list's (useMethodWords); the
 *  business's own methods keep the names they were given. English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_DESKTOP_PAYMENTS_WORDS = defineWords('office.setup.desktopPayments', {
  branchTitle: 'Payment methods — this branch',
  branchIntro: 'The ways to pay this branch takes, on every desktop POS and the web POS. Switch on the ones your customers use; old sales paid by a method you switch off still show in History and the reports.',
  leaveOne: 'Leave at least one method switched on for the points of sale.',
  couldNotSave: 'Could not save — this change needs a connection.',
  savedBranch: 'Saved for this branch',
  title: 'Payment methods',
  intro: 'Cash, M-Pesa and Card are always available. Add any other tenders you accept (e.g. Coop Card) — they appear at the POS and in reports. All are non-cash.',
  showingActive: 'Showing what\'s active on this POS.',
  cantReach: 'Can\'t reach the cloud to manage payment methods. Showing what\'s active on this POS — reconnect to add, rename, or remove.',
  couldNotLoad: 'Could not load payment methods.',
  couldNotAdd: 'Could not add',
  couldNotUpdate: 'Could not update',
  couldNotDelete: 'Could not delete',
  example: 'e.g. Coop Card',
  adding: 'Adding…',
  noCustom: 'No custom methods yet.',
});
