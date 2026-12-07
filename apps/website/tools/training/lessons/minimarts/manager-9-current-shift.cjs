// Manager 9: check the current shift. Manager › Sales › Current shift: the shift open on this POS — its sales and orders,
// the opening float, the cash the drawer should hold now, sales by each way of paying, and any voids.
const { signIn, afternoon } = require('../_common.cjs');
const kpi = (p, label) => p.getByText(label, { exact: true }).first().locator('..');
module.exports = {
  id: 'manager-9-current-shift', series: 'Manager', n: 9, title: 'Check the current shift', next: 'Read the monthly pack',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Current shift” tab.', at: (p) => p.getByRole('button', { name: 'Current shift', exact: true }).first() },
      { say: 'The shift open on this POS: Kevin’s, and how long it has been open.', at: (p) => p.getByText('Current Shift', { exact: true }).locator('..'), act: 'show', wait: 1000 },
      { say: 'The sales so far. Beside it, the number of orders.', at: (p) => kpi(p, 'Gross sales'), act: 'show' },
      { say: 'The cash the drawer should hold now: the opening float plus the cash sales.', at: (p) => kpi(p, 'Expected cash'), act: 'show' },
      { say: 'The sales by each way of paying.', at: (p) => p.getByText('Sales by payment method', { exact: true }).locator('xpath=ancestor::div[contains(@class, "rounded")][1]'), act: 'show' },
      { say: 'Any void in the shift is counted here, so nothing goes unnoticed.', at: (p) => p.getByText(/void(s)? this shift/).locator('..'), act: 'show' },
    ],
  }],
};
