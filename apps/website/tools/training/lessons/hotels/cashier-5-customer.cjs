// Cashier 5: a customer on the sale. "+ Customer" in the top bar (SaleCustomer, A607): name, phone (07XX…), "Save my
// details for next time" only when the customer agrees (the consent line is read to them); "Customer types it" turns the
// screen to them. "Use for this sale": the top bar shows the name; it goes on the receipt (and the phone to the M-Pesa prompt).
const { signIn } = require('../_common.cjs');
const box = (p) => p.getByTestId('sale-customer');
module.exports = {
  id: 'cashier-5-customer', series: 'Cashier', n: 5, title: 'Add a customer to a sale', next: 'Find an item by searching',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'For a takeaway, choose “Takeaway”.', at: (p) => p.getByRole('button', { name: 'Takeaway', exact: true }).last() },
      { say: 'Add the items. Here, a Pilau.', at: (p) => p.getByText('Pilau', { exact: true }).first() },
      { say: 'The customer wants their name on the receipt. Press “+ Customer” in the top bar.', at: (p) => p.getByTestId('pos-new-customer') },
      { say: 'Type their name.', at: (p) => box(p).getByPlaceholder('Name'), act: 'type', value: 'Mary Wambui' },
      { say: 'And their phone number.', at: (p) => box(p).getByTestId('sale-customer-phone'), act: 'type', value: '0712345678' },
      { say: 'Read them the line on the screen. Only if they agree, tick “Save my details for next time”.', at: (p) => box(p).getByTestId('sale-customer-save') },
      { say: 'Busy counter? “Customer types it” turns the screen so the customer types the details themselves.', at: (p) => box(p).getByTestId('sale-customer-types'), act: 'show' },
      { say: 'Press “Use for this sale”.', at: (p) => box(p).getByTestId('sale-customer-use') },
      { say: 'The top bar now shows the customer. Their name prints on the receipt, and an M-Pesa prompt can go to their phone.', at: (p) => p.getByTestId('pos-new-customer'), act: 'show', wait: 800 },
      { say: 'Press “Charge” and take payment as usual.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), act: 'show' },
    ],
  }],
};
