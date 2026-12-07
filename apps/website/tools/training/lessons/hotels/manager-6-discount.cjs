// Manager 6: give a discount. At Charge, "▸ Discount" opens the box (packages/ui DiscountBox): an amount, or a percentage
// with the button beside it. It is capped at the business's limit (config max_discount_pct, 20% on the demo). A typed
// discount is a manager's right (sales.discount); a cashier does not see the box.
const { signIn, afternoon } = require('../_common.cjs');
const pay = (p) => p.locator('.fixed').filter({ hasText: 'Total due' }).last();
module.exports = {
  id: 'manager-6-discount', series: 'Manager', n: 6, title: 'Give a discount', next: 'The Overview',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Only a manager can give a discount by hand. From the manager screen, press “Open POS”.', at: (p) => p.getByText('Open POS', { exact: true }).first(), wait: 800 },
      { say: 'Here it is a takeaway. Press “Takeaway”.', at: (p) => p.getByRole('button', { name: 'Takeaway', exact: true }).last() },
      { say: 'Ring up the sale as usual: here, Nyama Choma 1kg.', at: (p) => p.getByText('Nyama Choma 1kg', { exact: true }).first() },
      { say: 'Press “Charge”.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), wait: 700 },
      { say: 'Press “▸ Discount”.', at: (p) => pay(p).getByRole('button', { name: /Discount/ }).first() },
      { say: 'Type the discount. Here, 10.', at: (p) => pay(p).getByLabel('Discount'), act: 'type', value: '10' },
      { say: 'It is in shillings now. Press “KES” to make it a percentage.', at: (p) => pay(p).getByTestId('discount-box').getByRole('button') },
      { say: '10% off: KES 145. The total due is now KES 1,305.', at: (p) => pay(p).getByText('Total due').locator('..'), act: 'show', wait: 700 },
      { say: 'The POS caps a discount at the business’s limit, here 20%.', at: (p) => pay(p).getByTestId('discount-box'), act: 'show' },
      { say: 'Take the payment as usual. Press “Charge KES 1,305”.', at: (p) => pay(p).getByRole('button', { name: /^Charge KES/ }) },
      { say: '“Payment successful”. The discount is on the receipt and in the reports.', at: (p) => p.getByText('Payment successful', { exact: true }), act: 'show', wait: 1500 },
    ],
  }],
};
