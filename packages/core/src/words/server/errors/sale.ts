/**
 * server.errors.sale — the cloud's refusals of a sale and of what happens to it after (routes/orders.ts): sold out,
 * being counted, a discount not allowed, a void or refund refused, a kitchen void, moving a table, sending a receipt.
 *
 * A key is the refusal's CODE (as the cloud sends it), or CODE.<variant> where one code has more than one sentence. Each
 * English is the cloud's own words exactly, with {placeholders} where the cloud fills in a value: a screen finds the
 * sentence by its code (and, for the desktop, whose main process passes on only the words, by the words themselves) and
 * says it in its language; a sentence it cannot find shows as the cloud wrote it. See ./say.ts.
 */
import { defineWords } from '../../define';

export const ERR_SALE_WORDS = defineWords('server.errors.sale', {
  // ── stock (packages/core/stockGate.ts refusalText — one item; several items show as the cloud wrote them) ──
  'SOLD_OUT': '{name} is sold out. Remove it from the order to continue.',
  'SOLD_OUT.few': 'Only {count} of {name} left. Remove it from the order to continue.',
  'SOLD_OUT.part': '{name} is sold out (an item in it is out of stock). Remove it from the order to continue.',
  'SOLD_OUT.partFew': '{name}: not enough stock left of an item in it. Remove it from the order to continue.',
  'STOCK_COUNT_FROZEN': 'Being counted ({ref}): {items}. It can be sold again once it has been counted.',
  // ── making the sale ──
  'DISCOUNT_NOT_ALLOWED': 'You may not give a discount — ask a manager.',
  'BAD_BUYER_PIN': "The buyer's KRA PIN is not a KRA PIN (A or P, 9 digits and a letter — A123456789Z).",
  'SHIFT_OTHER_BRANCH': 'That drawer belongs to another branch.',
  'SHIFT_CLOSED': 'This shift was closed — open a new shift to keep selling.',
  'INVALID_SHIFT': "That drawer is not one of this branch's.",
  'ORDER_NUMBER_CONFLICT': 'Order number already exists — please retry.',
  'NOT_ENOUGH_POINTS': 'Insufficient loyalty points',
  'CUSTOMER_REQUIRED': 'A customer is required for a credit sale',
  'CUSTOMER_REQUIRED.points': 'Points can be redeemed only for a customer',
  'CREDIT_LIMIT_EXCEEDED': 'Credit limit exceeded. Available: {available}, required: {required}',
  'DISCOUNT_INVALID': 'Invalid discount',
  'ORDER_NOT_FOUND': 'Order not found',
  // ── void and refund ──
  'REASON_REQUIRED.refund': 'A reason is required to refund an order',
  'REASON_REQUIRED.void': 'A reason is required to void an order',
  'ALREADY_REFUNDED': 'That order has already been refunded',
  'ALREADY_VOIDED': 'Order is already voided',
  'ALREADY_VOIDED.refund': 'That order was voided — there is nothing to refund',
  'NOT_COMPLETED': 'Only a completed sale can be refunded',
  'NOTHING_PAID': 'No completed payment on that order — nothing was taken',
  // the window as the cloud words it (reversalRules.windowLabel): whole minutes or whole hours are said in full; any
  // other ("1 hour 30 minutes") is said without the length (the generic one), never with English inside it
  'VOID_WINDOW_EXPIRED': 'Orders can only be voided within {window} of the sale — refund it instead',
  'VOID_WINDOW_EXPIRED.minutes': 'Orders can only be voided within {count} minutes of the sale — refund it instead',
  'VOID_WINDOW_EXPIRED.hours': 'Orders can only be voided within {count} hours of the sale — refund it instead',
  'NOT_THIS_TILL': 'Only the POS that holds this sale can send its offline void or refund.',
  // ── a kitchen void (items taken back from an open order) ──
  'REASON_REQUIRED.kitchenVoid': 'Choose why these items are being taken back.',
  'COOKED_REQUIRED': 'Say whether the kitchen had already made them.',
  'NOTHING_TO_VOID': 'Nothing to void.',
  'NOT_ON_ORDER': 'That item is not on this order.',
  'MORE_THAN_ON_ORDER': 'Only {count} × {name} on this order.',
  'ORDER_NOT_OPEN': 'This order is {status} — a paid sale is voided or refunded instead.',
  'ORDER_NOT_OPEN.pay': 'Order is already {status}',
  'ORDER_NOT_OPEN.move': 'Only an open table order can be moved.',
  'TABLE_REQUIRED': 'Choose the table to move to.',
  // ── the receipt sent again ──
  'NO_REPRINT_RIGHT': 'Sending another person’s receipt again needs the reprint permission.',
  'NO_CUSTOMER_EDIT_RIGHT': 'Only someone who may edit customers sends a receipt to another number.',
  'NO_PHONE': 'No phone number for this customer',
});
