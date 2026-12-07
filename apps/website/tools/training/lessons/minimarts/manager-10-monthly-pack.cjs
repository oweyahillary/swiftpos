// Manager 10: read the monthly pack. Manager › Sales › Monthly pack (MonthlyPackTab): the branch's month as the books are kept,
// built on the cloud from every POS — the daily sales by way of paying with the cash expected and counted, the month's
// expenses, and the cash and M-Pesa books; the whole pack as an Excel file.
const { signIn, afternoon } = require('../_common.cjs');
module.exports = {
  id: 'manager-10-monthly-pack', series: 'Manager', n: 10, title: 'Read the monthly pack', next: 'Confirm credit sales',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Monthly pack” tab.', at: (p) => p.getByRole('button', { name: 'Monthly pack', exact: true }).first() },
      { say: 'This month so far, for the whole branch. Choose another month here.', at: (p) => p.locator('input[type="month"]').first(), act: 'show', wait: 1200 },
      { say: 'Each day: the sales by cash, M-Pesa and card, the cash expected and the cash counted.', at: (p) => p.locator('table').first(), act: 'show' },
      { say: 'A day the drawer was short shows in red, with who was on and the remark.', at: (p) => p.getByText('Short KES 350').first().locator('xpath=ancestor::tr[1]'), act: 'show' },
      { say: 'Press “Expenses” to see what was paid out this month.', at: (p) => p.getByRole('button', { name: /^Expenses \(/ }).first() },
      { say: 'Each expense by day, with its type and how it was paid.', at: (p) => p.getByRole('button', { name: /^Expenses \(/ }).first().locator('xpath=following::table[1]'), act: 'show', wait: 900 },
      { say: 'Press “Cash & M-Pesa books”.', at: (p) => p.getByRole('button', { name: /Cash & M-Pesa books/ }).first() },
      { say: 'A running balance for each way of paying, day by day, as an accountant keeps it.', at: (p) => p.locator('table').first(), act: 'show', wait: 900 },
      { say: 'Press “Download Excel” to hand the whole month to your accountant.', at: (p) => p.getByRole('button', { name: 'Download Excel', exact: true }).first(), act: 'show' },
    ],
  }],
};
