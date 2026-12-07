// Manager 2: void or refund a sale. Words follow the till's Help ("Void or refund a sale"): History in the top bar, the
// button reads "Void / Refund" inside the void window and "Refund" after it, choose why, a manager PIN once money has
// changed hands, and give the money back the same way it was paid. Cashiers do not see these buttons.
const { signIn } = require('../_common.cjs');
const box = (p) => p.locator('.fixed').filter({ hasText: 'Reason for' }).last();
const row = (p, n) => p.getByText(n, { exact: true }).locator('xpath=ancestor::tr');
module.exports = {
  id: 'manager-2-void-refund', series: 'Manager', n: 2, title: 'Void or refund a sale', next: 'Close the day',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'Only a manager can void or refund a sale. From the manager screen, press “Open POS”.', at: (p) => p.getByText('Open POS', { exact: true }).first(), wait: 800 },
      { say: 'Press “History” in the top bar.', at: (p) => p.getByRole('button', { name: 'History', exact: true }).first(), wait: 1200 },
      { say: 'Today’s orders. Inside 30 minutes of the sale the button reads “Void / Refund”; after that, “Refund”.', at: (p) => row(p, 'NG-0140').getByRole('button', { name: 'Refund', exact: true }), act: 'show' },
      { say: 'Order NG-0141 was rung up with the wrong items. Press its “Void / Refund”.', at: (p) => row(p, 'NG-0141').getByRole('button', { name: 'Void / Refund' }) },
      { say: '“Void” cancels the sale. “Refund” records money given back. Here, Void is chosen.', at: (p) => box(p).getByRole('button', { name: /^Void/ }), act: 'show', wait: 900 },
      { say: 'Choose why: “Wrong items ordered”.', at: (p) => box(p).getByRole('button', { name: 'Wrong items ordered', exact: true }) },
      { say: 'The sale was paid, so a manager PIN is needed. It is saved with the void.', at: (p) => box(p).getByPlaceholder('Manager or owner PIN'), act: 'type', value: '1234' },
      { say: 'Press “Confirm Void”.', at: (p) => box(p).getByRole('button', { name: /^Confirm/ }) },
      { say: 'The sale is voided. Open “History” again to check it.', at: (p) => p.getByRole('button', { name: 'History', exact: true }).first(), wait: 1000 },
      { say: 'NG-0141 now shows “voided”. Give the money back the same way it was paid: this one was cash.', at: (p) => row(p, 'NG-0141').getByText('voided', { exact: true }), act: 'show', wait: 1200 },
    ],
  }],
};
