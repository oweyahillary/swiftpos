/** office.setup.desktopMpesa — the desktop manager's Settings › M-Pesa for this branch (MpesaPanel). "Buy Goods" and "Paybill"
 *  are Safaricom's names and stay as they are; the number label says "Buy Goods till number" (Safaricom's own name, allowed by check-no-till-wording) where core says "Till number". English here
 *  (word for word core/mpesaReceive.ts MPESA_KINDS where it is theirs); Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_DESKTOP_MPESA_WORDS = defineWords('office.setup.desktopMpesa', {
  title: 'M-Pesa for this branch',
  intro: 'The number customers pay this branch to. It is printed on every receipt. The owner is told whenever it changes.',
  couldNotRead: 'Could not read the M-Pesa number — it needs a connection.',
  couldNotSave: 'Could not save — this change needs a connection.',
  inherited: 'Until this branch has its own, receipts print the business\'s: {number}.',
  howCustomersPay: 'How customers pay',
  number_buy_goods: 'Buy Goods till number',
  number_paybill: 'Business number',
  help_buy_goods: 'Customers choose Buy Goods and Services and enter this Buy Goods till number.',
  help_paybill: 'Customers choose Pay Bill, enter the business number and then the account number.',
  account: 'Account number',
  savedPrints: 'Saved — receipts print it now.',
});
