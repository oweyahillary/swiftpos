// Products 7: a product sold by weight (A577): the price is per kg; its scale code (PLU) matches the weighing scale's labels.
const { group, link, modal, row } = require('../_catalogue.cjs');
const w = (p) => modal(p).getByTestId('sold-by-weight');
module.exports = {
  id: 'catalogue-7-weight', series: 'Products', n: 7, title: 'Sell by weight', next: 'Generate barcodes',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'Beef and tomatoes are sold by weight: their price is per kg. Add onions the same way. Tap “+ New product”.', at: (p) => p.getByRole('button', { name: '+ New product' }), wait: 900 },
    { say: 'Type the name: “Onions (per kg)”.', at: (p) => modal(p).getByPlaceholder('e.g. Product name'), act: 'type', value: 'Onions (per kg)' },
    { say: 'Type the price of one kilogram: KES 90.', at: (p) => modal(p).locator('input[type=number]').nth(0), act: 'type', value: '90' },
    { say: 'And what one kilogram costs you: KES 60.', at: (p) => modal(p).locator('input[type=number]').nth(1), act: 'type', value: '60' },
    { say: 'Choose its category: Fresh produce.', at: (p) => modal(p).locator('select').first(), act: 'show', then: (p) => modal(p).locator('select').first().selectOption({ label: 'Fresh produce' }) },
    { say: 'Further down, switch on “Sold by weight”.', at: (p) => w(p).getByRole('button', { name: 'Sold by weight' }) },
    { say: 'Choose how the weight shows on the receipt: in kilograms or in grams.', at: (p) => w(p).locator('select'), act: 'show', wait: 500 },
    { say: 'Type its scale code (PLU): 103, the same code as on your weighing scale. The scale’s labels then scan straight in, with the right weight.', at: (p) => w(p).getByPlaceholder('e.g. 1234'), act: 'type', value: '103' },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'Onions are on sale at KES 90 a kg. Tapped on the POS, they ask for the weight first.', at: (p) => row(p, 'Onions (per kg)'), act: 'show', wait: 800 },
  ] }],
};
