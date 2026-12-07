// Table service 4: print the bill and split it. "Print bill" (online licence) prints the open order on the receipt
// printer under "BILL - NOT A RECEIPT" (main escpos:printBill) — nothing is saved. "Split bill" opens the payment screen on
// "Split the bill" (@zaptill/ui BillSplit): Evenly per person, or By item per guest; "Use these 2 parts" makes one payment
// per person (PaymentModal splitBetween), each paid any way.
const { signIn } = require('../_common.cjs');
const tile = (p, t) => p.getByRole('button').filter({ has: p.getByText(t, { exact: true }) }).first();
const person = (p, who) => p.getByText(who, { exact: true }).locator('xpath=ancestor::div[.//input][1]');
const pay = (p) => p.locator('.fixed').filter({ hasText: 'Payment' }).last();
module.exports = {
  id: 'tables-4-bill-split', series: 'Table service', n: 4, title: 'Print the bill and split it', next: 'Move a table',
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'Table T5 asks for the bill. Tap T5.', at: (p) => tile(p, 'T5'), wait: 800 },
      { say: 'Press “Print bill”. The bill prints for the table to check. It is not a receipt, and nothing is paid yet.', at: (p) => p.getByTestId('cart-print-bill') },
      { say: '“The bill is printing.” Take it to the table.', at: (p) => p.getByTestId('bill-msg'), act: 'show' },
      { say: 'The two guests pay half each. Press “Split bill”.', at: (p) => p.getByTestId('cart-split-bill') },
      { say: '“Evenly” shares the bill between the people. “By item” lets each guest pay for what they had.', at: (p) => p.getByTestId('bill-split'), act: 'show', wait: 900 },
      { say: 'Two people: KES 1,050 each. Press “+” for more people.', at: (p) => p.getByTestId('split-count').locator('..'), act: 'show' },
      { say: 'Press “Use these 2 parts”.', at: (p) => p.getByTestId('split-use') },
      { say: 'One payment for each person, KES 1,050 each. The first guest pays cash.', at: (p) => person(p, 'Person 1'), act: 'show', wait: 700 },
      { say: 'The second guest pays by card. Tap “Card” for Person 2.', at: (p) => person(p, 'Person 2').getByRole('button', { name: /Card$/ }) },
      { say: 'Take both payments, then press “Charge KES 2,100”.', at: (p) => pay(p).getByRole('button', { name: /^Charge KES/ }) },
      { say: '“Payment successful”. The receipt shows both payments, and table T5 is free again.', at: (p) => p.getByText('Payment successful', { exact: true }), act: 'show', wait: 1500 },
    ],
  }],
};
