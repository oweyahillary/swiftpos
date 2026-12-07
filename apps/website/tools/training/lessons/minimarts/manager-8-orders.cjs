// Manager 8: see the orders. Manager › Sales › Orders: every POS at the branch (from the cloud) or this POS only, by period;
// tap an order to see what was in it and how it was paid (OrderDetailPanel); the Daily Sales Report as Excel, or a CSV.
const { signIn, afternoon } = require('../_common.cjs');
const detail = (p) => p.getByTestId('order-detail');
module.exports = {
  id: 'manager-8-orders', series: 'Manager', n: 8, title: 'See the orders', next: 'Check the current shift',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: '“Orders” opens first: every order today, with its total and status.', at: (p) => p.getByTestId('manager-order-row').first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'It covers every point of sale at this branch. “This POS” shows only the one you are on.', at: (p) => p.getByRole('button', { name: 'All points of sale at this branch' }).first(), act: 'show' },
      { say: 'Choose the period: today, yesterday, 7 or 30 days, this month, or your own dates.', at: (p) => p.getByRole('button', { name: '7 days', exact: true }).first().locator('..'), act: 'show' },
      { say: 'Tap an order to see inside it. Here, KW-0140.', at: (p) => p.getByTestId('manager-order-row').filter({ hasText: 'KW-0140' }).first() },
      { say: 'Its items, the bill, and how it was paid: part cash, part M-Pesa.', at: (p) => detail(p), act: 'show', wait: 1000 },
      { say: 'Close it with ×.', at: (p) => detail(p).getByRole('button', { name: 'Close' }) },
      { say: 'For your records, download the Daily Sales Report as an Excel file, or the list as a CSV.', at: (p) => p.getByRole('button', { name: /Daily Sales Report/ }).first(), act: 'show', wait: 600 },
    ],
  }],
};
