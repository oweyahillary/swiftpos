// Table service 5: move a table. "Transfer" (online licence, a dine-in order with a table) lists the free tables
// (TransferTableModal); the order takes the new table and, when the kitchen has some of it, the kitchen gets a MOVED
// ticket (main kitchen:move) — "Moved to Table T6. The kitchen has a MOVED ticket."
const { signIn } = require('../_common.cjs');
const tile = (p, t) => p.getByRole('button').filter({ has: p.getByText(t, { exact: true }) }).first();
module.exports = {
  id: 'tables-5-transfer', series: 'Table service', n: 5, title: 'Move a table', next: 'A delivery order',
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'The guests at T2 want to move outside, to T6. Tap T2.', at: (p) => tile(p, 'T2'), wait: 800 },
      { say: 'Press “Transfer”.', at: (p) => p.getByTestId('cart-transfer') },
      { say: 'Only the free tables are offered. Tap “T6”.', at: (p) => p.getByTestId('transfer-table').getByRole('button', { name: 'T6', exact: true }), wait: 700 },
      { say: 'The order is now on T6. The kitchen gets a “MOVED” ticket, so the food goes to the right table.', at: (p) => p.getByTestId('bill-msg'), act: 'show' },
      { say: 'Press “← Tables”.', at: (p) => p.getByRole('button', { name: '← Tables' }) },
      { say: 'T6 has the order now, and T2 is free for the next guests.', at: (p) => tile(p, 'T6'), act: 'show', wait: 900 },
    ],
  }],
};
