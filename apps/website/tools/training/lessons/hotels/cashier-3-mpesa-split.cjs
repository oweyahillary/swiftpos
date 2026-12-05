// Cashier 3: take M-Pesa, then split one bill between M-Pesa and cash. Words follow the till's Help ("M-Pesa payment is
// not confirming": never release goods without a code or a confirmation on the screen). The code is typed by hand in
// Reference, which every till has; the M-Pesa prompt to the customer's phone shows only where the business has set it up.
const { signIn } = require('../_common.cjs');
const order = (items) => async (p) => {
  await signIn(p);
  await p.getByRole('button', { name: 'Takeaway', exact: true }).last().click(); await p.waitForTimeout(500);
  for (const i of items) { await p.getByText(i, { exact: true }).first().click(); await p.waitForTimeout(300); }
};
const pay = (p) => p.locator('.fixed');
// A payment line's Amount box (0 = the first line), found by its label so the Tip box is never picked.
const amt = (p, i) => pay(p).getByText('Amount', { exact: true }).nth(i).locator('..').locator('input');
module.exports = {
  id: 'cashier-3-mpesa-split', series: 'Cashier', n: 3, title: 'Take M-Pesa and split a payment', next: 'Close your shift',
  segments: [
    {
      scenario: { shiftOpen: true }, setup: order(['Nyama Choma 1kg', 'Kachumbari']),
      steps: [
        { say: 'The order is ready: KES 1,600. Press “Charge”.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last() },
        { say: 'The customer pays by M-Pesa. Choose “M-Pesa”.', at: (p) => pay(p).locator('button').filter({ hasText: /M-?Pesa$/ }) },
        { say: 'Ask to see the customer’s M-Pesa message. Type its code in “Reference”.', at: (p) => pay(p).getByPlaceholder('QHX4K2L9MP'), act: 'type', value: 'SKL4H7T2QX' },
        { say: 'Never hand over the goods without an M-Pesa code, or a confirmation on the screen.', at: (p) => pay(p).getByPlaceholder('QHX4K2L9MP'), act: 'show' },
        { say: 'Press “Charge”.', at: (p) => pay(p).getByRole('button', { name: /Charge KES/ }) },
        { say: '“Payment successful”. The M-Pesa code is saved with the sale.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }), act: 'show', wait: 1500 },
      ],
    },
    {
      scenario: { shiftOpen: true }, setup: order(['Nyama Choma 1kg', 'Kachumbari']),
      steps: [
        { say: 'Now a customer pays part by M-Pesa and the rest in cash. Press “Charge”.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last() },
        { say: 'Choose “M-Pesa” for the first part.', at: (p) => pay(p).locator('button').filter({ hasText: /M-?Pesa$/ }) },
        { say: 'Press “Split payment” to add a second way to pay.', at: (p) => pay(p).getByText(/Split payment/) },
        { say: 'The customer sends KES 1,000 by M-Pesa. Type 1000 in the M-Pesa line’s “Amount”.', at: (p) => amt(p, 0), act: 'type', value: '1000' },
        { say: 'Type the code from the customer’s M-Pesa message in “Reference”.', at: (p) => pay(p).getByPlaceholder('QHX4K2L9MP'), act: 'type', value: 'SKL8M2R5TA' },
        { say: 'The rest, KES 600, is on the cash line. The customer hands you exactly that: press “Exact”.', at: (p) => pay(p).getByRole('button', { name: 'Exact', exact: true }) },
        { say: 'M-Pesa and cash now add up to the total. Press “Charge”.', at: (p) => pay(p).getByRole('button', { name: /Charge KES/ }) },
        { say: '“Payment successful”. Both payments are saved on the one sale.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }), act: 'show', wait: 1500 },
      ],
    },
  ],
};
