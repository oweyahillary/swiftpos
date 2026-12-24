/**
 * server.errors.shift — the cloud's refusals around a cashier's drawer (routes/shifts.ts): opening one twice, closing
 * someone else's, the count not matching, unpaid kitchen orders, a manager confirming the count, cash in / out and an
 * expense paid from the drawer. Keys and English as in ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_SHIFT_WORDS = defineWords('server.errors.shift', {
  'DRAWER_ALREADY_OPEN': 'This terminal already has an open drawer session. Close it before opening a new one.',
  'SHIFT_NOT_YOURS': 'Only the cashier who opened this shift, or a manager, can close it.',
  'SHIFT_NOT_YOURS.drawer': 'Not your drawer',
  'COUNT_MISMATCH': 'Denomination count ({counted}) does not match closing float ({float})',
  'UNPAID_KITCHEN_ORDERS': {
    one: '{count} order was sent to the kitchen and not paid ({orders}). Charge them, or have a manager void them, before ending the shift.',
    other: '{count} orders were sent to the kitchen and not paid ({orders}). Charge them, or have a manager void them, before ending the shift.',
  },
  'NOTE_REQUIRED.variance': 'A note is required to close a shift with a cash variance',
  'REASON_REQUIRED.forceClose': 'A reason is required to force-close a shift',
  'NO_OPEN_SHIFT': 'Open shift not found',
  'ALREADY_CLOSED': 'This shift is already closed.',
  // ── a manager confirms the cashier's count ──
  'PIN_REQUIRED': 'Enter the manager\'s PIN.',
  'COUNTS_REQUIRED': 'Enter the counted amount for every payment method.',
  'NOT_THIS_TILL.shift': 'Only the POS that holds this shift can send its confirmation.',
  'SHIFT_OPEN': 'The cashier has not closed this shift yet.',
  'ALREADY_CONFIRMED': 'This shift is already confirmed.',
  'NOT_A_CONFIRMER': 'The person who confirmed this shift may not confirm shifts.',
  'CONFIRMER_REQUIRED': 'A manager must confirm this shift — enter a manager\'s PIN.',
  'REASON_REQUIRED.count': 'Give a reason where your count differs from the cashier\'s: {methods}.',
  'MANAGER_ONLY': 'A manager signs in to see the branch.',
  'MANAGER_ONLY.shift': 'A manager signs in to see another POS\'s shift.',
  // ── cash in / out, expenses from the drawer ──
  'REASON_REQUIRED.cash': 'Say why the cash came in or went out (a reason) — e.g. "change from the bank".',
  'BAD_AMOUNT.float': 'amount must be greater than zero',
  'BAD_AMOUNT.expense': 'Enter an amount greater than zero.',
  'DESCRIPTION_REQUIRED': 'Say what the money was for (description).',
  'EXPENSE_TYPE_GONE': 'That expense type no longer exists — pick another.',
  'CATEGORY_IN_USE': 'Cannot delete — {count} expense(s) use this category. Re-categorise them first.',
});
