/** office.setup.desktopReversal — the desktop manager's Settings › Voids & refunds (ReversalRulesPanel; the owner's rules). The
 *  payment methods' names and the minutes / hours come from office.setup.voidRefund (the web's same screen). English here;
 *  Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_DESKTOP_REVERSAL_WORDS = defineWords('office.setup.desktopReversal', {
  title: 'Voids & refunds',
  intro: 'Managers and the owner void and refund — never cashiers.',
  yours: 'These rules are yours; they apply on every POS and on the web.',
  ownerOnly: 'Only the owner can change these rules.',
  couldNotSave: 'Could not save — this change needs a connection.',
  wholeMinutes: 'Enter whole minutes from {min} to {max}.',
  amountUpTo: 'Enter an amount up to {max}, or leave it empty.',
  voidWindow: 'Void window',
  voidWindowHelp: 'How long after a sale a manager may still void it; after that, refund. The owner may void at any time.',
  minutesNow: 'minutes ({window}; default 30)',
  offlineRefunds: 'Refunds while the POS is offline',
  offlineRefundsHelp: 'A refund hands back each payment in the method it came in. Offline, a POS refunds only a sale paid entirely in the methods ticked here; it sends the refund to the cloud when it reconnects.',
  offlineWeb: 'Offline: also web sales on this POS\'s drawer',
  offlineWebHelp: 'Offline, a desktop POS voids and refunds only the sales it rang itself. On: also the web POS sales on its drawer.',
  freeDelivery: 'Allow free delivery',
  freeDeliveryHelp: 'On: the cashier may tick Free delivery. The fee is still entered and the rider is still paid it from the drawer; the customer pays none of it. Off: the customer always pays the fee.',
  freeOver: 'Free delivery from a bill of',
  freeOverHelp: 'A delivery whose bill reaches this amount is free automatically: the customer pays no fee, the rider is still paid it from the drawer. Leave empty for none.',
  none: 'None',
});
