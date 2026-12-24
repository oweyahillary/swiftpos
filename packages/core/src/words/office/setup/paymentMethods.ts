/** office.setup.paymentMethods — Settings › Business › Payments (ways to pay, the business's own methods, delivery platforms). English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_PAYMENT_METHODS_WORDS = defineWords('office.setup.paymentMethods', {
  couldNotLoad: 'Could not load payment methods',
  couldNotAdd: 'Could not add the method',
  couldNotRename: 'Could not rename',
  couldNotUpdate: 'Could not update',
  deleteTitle: 'Delete "{name}"?',
  deleteMessage: 'It will no longer be offered at the POS. Past sales that used it keep their record.',
  waysToPay: 'Ways to pay',
  waysToPayHint: 'Which ways of paying the POS offers. A branch can choose its own in Branches.',
  ownMethods: 'Your own payment methods',
  ownMethodsHint: 'Cash, M-Pesa and Card are always there. Add any other way you accept (Coop Card, Airtel Money, a house account). They appear at the POS and in your payment reports, and count as non-cash.',
  example: 'e.g. Coop Card',
  adding: 'Adding…',
  noCustom: 'No custom methods yet. Add one above.',
  rename: 'Rename',
  platforms: 'Delivery platforms',
  platformsHint: 'What Glovo, Uber Eats and Bolt Food orders cost: a percentage or an amount per item, and how prices are rounded.',
});
