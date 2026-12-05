// Cashier 2 (minimart): scan, weigh and take cash. A barcode scanner types the code and Enter (a keyboard wedge): the POS
// adds the item at once (POSPage's scanner listener). An item sold by weight asks for the kilograms (WeightModal):
// price per kg × weight. Then Charge, Cash, the customer's note under Tendered, the change, Charge.
const { signIn } = require('../_common.cjs');
// What a scanner does: the barcode's digits, fast, then Enter — with nothing typed-in focused, as at the counter.
const scan = (code) => async (p) => { await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.type(code, { delay: 5 }); await p.keyboard.press('Enter'); };
const pad = (p) => p.getByTestId('weight-modal');
const keys = (ks) => async (p) => { for (const k of ks) await pad(p).getByRole('button', { name: k, exact: true }).click(); };
module.exports = {
  id: 'cashier-2-scan-sale', series: 'Cashier', n: 2, title: 'Scan, weigh and take cash', next: 'Take M-Pesa and split a payment',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'Your shift is open. The sale builds up on the right as you add items.', at: (p) => p.getByText('Add products to get started'), act: 'show' },
      { say: 'Scan the item’s barcode with the scanner. Here, a Milk 1L. It goes straight onto the sale.', at: (p) => p.getByText('Add products to get started'), act: 'show', then: scan('6161100000002'), wait: 700 },
      { say: 'Milk 1L, KES 120. Scan the next item: Maize Flour 2kg.', at: (p) => p.getByText('Milk 1L', { exact: true }).last(), act: 'show', then: scan('6161100000009'), wait: 700 },
      { say: 'No barcode? Tap the item on the screen. Tomatoes are sold by weight.', at: (p) => p.getByText('Tomatoes (per kg)', { exact: true }).first(), wait: 700 },
      { say: 'Weigh them on the scale and type the kilograms on the keypad: 1.25 kg.', at: (p) => pad(p).locator('.grid'), act: 'show', then: keys(['1', '.', '2', '5']), wait: 500 },
      { say: 'ZapTill works out the amount: 1.25 kg at KES 120 a kilo is KES 150.', at: (p) => p.getByTestId('weight-amount').locator('..'), act: 'show' },
      { say: 'Press “Add”.', at: (p) => p.getByTestId('weight-add'), wait: 600 },
      { say: 'Three items. The total is at the bottom: KES 455.', at: (p) => p.getByText('Total', { exact: true }).last(), act: 'show' },
      { say: 'Press “Charge” to take payment.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last() },
      { say: 'The payment box opens with “Cash” already chosen.', at: (p) => p.locator('.fixed button').filter({ hasText: /Cash$/ }), act: 'show' },
      { say: 'The customer hands you KES 500. Tap 500 under “Tendered”.', at: (p) => p.locator('.fixed').getByRole('button', { name: '500', exact: true }) },
      { say: 'ZapTill works out the change: KES 45. Count it out to the customer.', at: (p) => p.locator('.fixed').getByText('Change', { exact: true }).locator('..'), act: 'show' },
      { say: 'Press “Charge KES 455”.', at: (p) => p.locator('.fixed').getByRole('button', { name: /Charge KES/ }) },
      { say: '“Payment successful”. The sale is saved and the receipt prints. Press “New order” for the next customer.', at: (p) => p.getByRole('button', { name: /New (order|sale)/ }), act: 'show', wait: 1500 },
    ],
  }],
};
