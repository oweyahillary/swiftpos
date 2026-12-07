// Cashier 2: make a sale and take cash. A takeaway at the demo restaurant: two items, Charge, Cash already chosen, the
// customer's KES 1,000 under Tendered, the change, Charge, Payment successful.
const { signIn } = require('../_common.cjs');
module.exports = {
  id: 'cashier-2-cash-sale', series: 'Cashier', n: 2, title: 'Make a sale and take cash', next: 'Take M-Pesa and split a payment',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'Your shift is open. For a customer taking food away, choose “Takeaway”.', at: (p) => p.getByRole('button', { name: 'Takeaway', exact: true }).last() },
      { say: 'Tap each item the customer wants. Here, a Quarter Chicken.', at: (p) => p.getByText('Quarter Chicken', { exact: true }) },
      { say: 'And a Passion Juice.', at: (p) => p.getByText('Passion Juice', { exact: true }) },
      { say: 'Each item goes on the order on the right. The total is at the bottom.', at: (p) => p.getByText('Total', { exact: true }).last(), act: 'show' },
      { say: 'Press “Charge” to take payment.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last() },
      { say: 'The payment box opens with “Cash” already chosen.', at: (p) => p.locator('.fixed button').filter({ hasText: /Cash$/ }), act: 'show' },
      { say: 'The customer hands you KES 1,000. Tap 1,000 under “Tendered”.', at: (p) => p.locator('.fixed').getByRole('button', { name: '1,000', exact: true }) },
      { say: 'ZapTill works out the change: KES 100. Count it out to the customer.', at: (p) => p.locator('.fixed').getByText('Change', { exact: true }).locator('..'), act: 'show' },
      { say: 'Press “Charge KES 900”.', at: (p) => p.locator('.fixed').getByRole('button', { name: /Charge KES/ }) },
      { say: '“Payment successful”. The sale is saved and the receipt prints. Press “New order” for the next customer.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }), act: 'show', wait: 1500 },
    ],
  }],
};
