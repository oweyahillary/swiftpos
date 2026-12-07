// Cashier 6: find an item by searching. The search box above the grid (POSPage) filters every item by name as you type;
// a tap adds it; the ✕ in the box (or clearing it) shows everything again.
const { signIn } = require('../_common.cjs');
const search = (p) => p.getByPlaceholder(/^Search/).first();
module.exports = {
  id: 'cashier-6-search', series: 'Cashier', n: 6, title: 'Find an item by searching', next: null,
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'For a takeaway, choose “Takeaway”.', at: (p) => p.getByRole('button', { name: 'Takeaway', exact: true }).last() },
      { say: 'With a long menu, searching is quicker than looking. Tap the search box above the items.', at: (p) => search(p) },
      { say: 'Type a few letters of the dish: “chap”.', at: (p) => search(p), act: 'type', value: 'chap' },
      { say: 'Only the matching items are left. Tap the one the customer wants.', at: (p) => p.getByText('Chapati', { exact: true }).first(), wait: 700 },
      { say: 'It goes on the order.', at: (p) => p.getByTestId('cart-line').first(), act: 'show' },
      { say: 'Tap “Clear ✕” to see every item again.', at: (p) => p.getByRole('button', { name: /Clear ✕/ }).first() },
      { say: 'All the items are back. Carry on with the sale.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), act: 'show', wait: 600 },
    ],
  }],
};
