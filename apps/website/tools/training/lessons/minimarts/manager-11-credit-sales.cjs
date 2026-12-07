// Manager 11: confirm credit sales. Manager › Sales › Credit sales (CreditSalesTab): every sale on account waits for a
// manager — Confirm the ones that were done, Dispute one that was not right, with the reason (it stays owed until the sale
// is voided or refunded).
const { signIn, afternoon } = require('../_common.cjs');
const row = (p, who) => p.getByTestId('credit-row').filter({ hasText: who }).first();
module.exports = {
  id: 'manager-11-credit-sales', series: 'Manager', n: 11, title: 'Confirm credit sales', next: 'Record an expense',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Credit sales” tab.', at: (p) => p.getByRole('button', { name: 'Credit sales', exact: true }).first() },
      { say: 'Sales put on a customer’s account wait here for a manager: the customer, the amount, the cashier and the time.', at: (p) => p.getByTestId('credit-row').first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'Grace Day Care took KES 3,450 on account, served by Kevin. It was done, so press “Confirm”.', at: (p) => row(p, 'Grace Day Care').getByTestId('credit-confirm') },
      { say: '“Confirmed.” It leaves the list.', at: (p) => p.getByText('Confirmed.', { exact: true }), act: 'show', wait: 900 },
      { say: 'If a sale on account was not right, press “Dispute”.', at: (p) => row(p, 'Kahawa Barracks Mess').getByTestId('credit-dispute') },
      { say: 'Say why.', at: (p) => row(p, 'Kahawa Barracks Mess').getByPlaceholder('Why?'), act: 'type', value: 'Customer says this order was not theirs' },
      { say: 'Press “Dispute”.', at: (p) => row(p, 'Kahawa Barracks Mess').getByRole('button', { name: 'Dispute', exact: true }) },
      { say: 'A disputed sale stays owed until it is voided or refunded, so check it with the cashier.', at: (p) => p.getByText(/^Disputed \(/).locator('..'), act: 'show', wait: 900 },
    ],
  }],
};
