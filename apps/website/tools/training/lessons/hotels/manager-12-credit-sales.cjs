// Manager 12: confirm credit sales. Manager › Sales › Credit sales (CreditSalesTab): every sale on account waits for a
// manager — Confirm the ones that were done, Dispute one that was not right, with the reason (it stays owed until the sale
// is voided or refunded).
const { signIn, afternoon } = require('../_common.cjs');
const row = (p, who) => p.getByTestId('credit-row').filter({ hasText: who }).first();
module.exports = {
  id: 'manager-12-credit-sales', series: 'Manager', n: 12, title: 'Confirm credit sales', next: 'Record an expense',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Credit sales” tab.', at: (p) => p.getByRole('button', { name: 'Credit sales', exact: true }).first() },
      { say: 'Sales put on a customer’s account wait here for a manager: the customer, the amount, the cashier and the time.', at: (p) => p.getByTestId('credit-row').first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'Acme Offices took KES 4,850 on account, served by Wanjiru. It was done, so press “Confirm”.', at: (p) => row(p, 'Acme Offices').getByTestId('credit-confirm') },
      { say: '“Confirmed.” It leaves the list.', at: (p) => p.getByText('Confirmed.', { exact: true }), act: 'show', wait: 900 },
      { say: 'If a sale on account was not right, press “Dispute”.', at: (p) => row(p, 'Riverside Apartments').getByTestId('credit-dispute') },
      { say: 'Say why.', at: (p) => row(p, 'Riverside Apartments').getByPlaceholder('Why?'), act: 'type', value: 'Customer says this order was not theirs' },
      { say: 'Press “Dispute”.', at: (p) => row(p, 'Riverside Apartments').getByRole('button', { name: 'Dispute', exact: true }) },
      { say: 'A disputed sale stays owed until it is voided or refunded, so check it with the cashier.', at: (p) => p.getByText(/^Disputed \(/).locator('..'), act: 'show', wait: 900 },
    ],
  }],
};
