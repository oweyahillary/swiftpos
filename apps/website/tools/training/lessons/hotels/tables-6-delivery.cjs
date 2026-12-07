// Table service 6: a delivery order. "Delivery" in the order panel, the rider's name (POSPage rider-name; required only
// when the business charges a delivery fee — off here), the address as the order's note, Send to kitchen, then Charge.
const { signIn } = require('../_common.cjs');
const note = (p) => p.getByTestId('note-modal');
const pay = (p) => p.locator('.fixed').filter({ hasText: 'Total due' }).last();
module.exports = {
  id: 'tables-6-delivery', series: 'Table service', n: 6, title: 'A delivery order', next: null,
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'A customer phones for a delivery. Press “Takeaway” on the table map to open the menu.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first(), wait: 800 },
      { say: 'Then choose “Delivery” in the order panel.', at: (p) => p.getByRole('button', { name: 'Delivery', exact: true }) },
      { say: 'Type the name of the rider taking it: Brian.', at: (p) => p.getByTestId('rider-name'), act: 'type', value: 'Brian' },
      { say: 'Add what they ordered: a Pilau…', at: (p) => p.getByText('Pilau', { exact: true }).first() },
      { say: '…a Kachumbari…', at: (p) => p.getByText('Kachumbari', { exact: true }).first() },
      { say: '…and a Soda.', at: (p) => p.getByText('Soda 500ml', { exact: true }).first() },
      { say: 'Put the address in the order’s note. Press “+ Note for the order”.', at: (p) => p.getByTestId('order-note-btn') },
      { say: 'Type the address and the phone number.', at: (p) => note(p).locator('textarea'), act: 'type', value: 'Riverside Apartments, block B, door 12. 0722 000 111' },
      { say: 'Press “Save note”. It prints on the kitchen ticket and the receipt.', at: (p) => note(p).getByRole('button', { name: 'Save note' }) },
      { say: 'Press “Send to kitchen” so the cooking starts.', at: (p) => p.getByRole('button', { name: /Send to kitchen/ }) },
      { say: 'Here the customer paid in cash when ordering. Press “Charge”.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), wait: 700 },
      { say: 'Cash is chosen and the amount is exact. Press “Charge KES 800”.', at: (p) => pay(p).getByRole('button', { name: /^Charge KES/ }) },
      { say: '“Payment successful”. The sale is saved as a delivery by Brian. The receipt, with the address, goes with him.', at: (p) => p.getByText('Payment successful', { exact: true }), act: 'show', wait: 1500 },
    ],
  }],
};
