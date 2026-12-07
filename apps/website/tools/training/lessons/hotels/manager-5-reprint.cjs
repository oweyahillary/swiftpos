// Manager 5: reprint a receipt. POS › History: tap a sale to open it (OrderDetailPanel: its items and payments) and press
// "Reprint receipt" — the copy is marked duplicate. Reprint is the manager's (sales.reprint); a cashier does not see it.
const { signIn, afternoon } = require('../_common.cjs');
const detail = (p) => p.getByTestId('order-detail');
module.exports = {
  id: 'manager-5-reprint', series: 'Manager', n: 5, title: 'Reprint a receipt', next: 'Give a discount',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'A customer asks for another copy of their receipt. From the manager screen, press “Open POS”.', at: (p) => p.getByText('Open POS', { exact: true }).first(), wait: 800 },
      { say: 'Press “History” in the top bar.', at: (p) => p.getByRole('button', { name: 'History', exact: true }).first(), wait: 1200 },
      { say: 'Today’s orders. Tap the customer’s order, NG-0142, to open it.', at: (p) => p.getByTestId('history-row').filter({ hasText: 'NG-0142' }).first() },
      { say: 'It shows the Nyama Choma, Kachumbari, Ugali and two Chapati.', at: (p) => detail(p).getByTestId('order-detail-items'), act: 'show', wait: 1000 },
      { say: 'Press “Reprint receipt”.', at: (p) => detail(p).getByTestId('order-detail-reprint') },
      { say: 'The copy prints, marked as a duplicate, so it cannot pass for a second sale.', at: (p) => detail(p).getByTestId('order-detail-note'), act: 'show', wait: 900 },
      { say: 'Only a manager can reprint. A cashier does not see this button.', at: (p) => detail(p).getByTestId('order-detail-reprint'), act: 'show' },
    ],
  }],
};
