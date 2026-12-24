/**
 * server.errors.stock — stock moved between branches, asked for from another branch, counted, wasted or returned to a
 * supplier (routes/stock.ts, routes/stockTakes.ts, routes/wastage.ts, routes/payables.ts). Keys and English as in
 * ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_STOCK_WORDS = defineWords('server.errors.stock', {
  // ── a transfer ──
  'SAME_BRANCH.transfer': 'Source and destination branches must be different',
  'INVALID_QUANTITY.transfer': 'Every item needs a product and a quantity greater than zero',
  'NOT_SOURCE': 'Only the sending branch can despatch or cancel this transfer.',
  'NOT_DESTINATION': 'Only the receiving branch can confirm this transfer arrived.',
  'invalid_received_qty': 'Received quantity must be between 0 and the sent quantity ({sent}) for every line.',
  // ── stock asked for from another branch ──
  'TO_BRANCH_REQUIRED': 'Choose the branch the stock is for.',
  'NOT_YOUR_BRANCH.stock': 'You can ask for stock only for your own branch.',
  'SAME_BRANCH': 'Ask another branch — this is the branch the stock is for.',
  'INVALID_QUANTITY': 'Ask for a quantity above 0.',
  'INVALID_QUANTITY.send': 'Send a quantity above 0.',
  'ALREADY_REQUESTED': 'This branch already asked them for this item — wait for their answer, or cancel it first.',
  'NOT_REQUESTER': 'Only the branch that asked can cancel this request.',
  'NOT_SENDER': 'Only the branch that was asked can answer this request.',
  'REASON_REQUIRED.decline': 'Say why it is declined.',
  'NOT_ENOUGH_STOCK': 'This branch holds {count} — send that or less, or decline.',
  'SEARCH_TOO_SHORT': 'Type at least {count} letters of the item.',
  // ── wastage and supplier returns ──
  'MORE_THAN_HELD': '{name}: only {count} at this branch.',
  'MORE_THAN_HELD.hidden': '{name}: not enough stock at this branch.',
  // ── a stock count ──
  'COUNT_OPEN': '{ref} is still open at {branch}. Finish or cancel it first.',
  'COUNT_OPEN.now': 'A count was just started at this branch.',
  'NOT_COUNTING': 'This count has been handed in for review.',
  'NOT_COUNTING.closed': 'This count is closed.',
  'NOT_COUNTING.submit': 'Only a count in progress can be handed in.',
  'NOTHING_COUNTED': 'Count at least one item first.',
});
