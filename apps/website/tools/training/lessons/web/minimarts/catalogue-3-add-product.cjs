// Products 3: add a product: name, price, cost (the margin), category and the barcode on its pack.
const { group, link, modal, row } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-3-add-product', series: 'Products', n: 3, title: 'Add a product', next: 'Change a price',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”: everything you sell.', at: (p) => link(p, 'Products') },
    { say: 'Each product shows its photo, its category, its price and what it costs you. The same list serves both branches.', at: (p) => row(p, 'Cooking Oil 1L'), act: 'show', wait: 900 },
    { say: 'Tap “+ New product”.', at: (p) => p.getByRole('button', { name: '+ New product' }) },
    { say: 'Type the product’s name, as the cashier and the receipt will show it: “Biscuits 200g”.', at: (p) => modal(p).getByPlaceholder('e.g. Product name'), act: 'type', value: 'Biscuits 200g' },
    { say: 'Type its price: KES 95.', at: (p) => modal(p).locator('input[type=number]').nth(0), act: 'type', value: '95' },
    { say: 'Type what it costs you to buy: KES 70. ZapTill shows the margin under it.', at: (p) => modal(p).locator('input[type=number]').nth(1), act: 'type', value: '70' },
    { say: 'Choose its category: Snacks.', at: (p) => modal(p).locator('select').first(), act: 'show', then: (p) => modal(p).locator('select').first().selectOption({ label: 'Snacks' }) },
    { say: 'Scan the barcode on the pack with your barcode scanner, or type it. The POS then finds the product when it is scanned.', at: (p) => modal(p).getByPlaceholder('Scan or type, or Generate'), act: 'type', value: '6164001234567' },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'To find a product quickly, type part of its name, or its barcode, in the search box.', at: (p) => p.getByPlaceholder('Search products…'), act: 'type', value: 'biscuits', wait: 800 },
    { say: 'Biscuits 200g is on sale at KES 95. Each POS sells it after its next refresh.', at: (p) => row(p, 'Biscuits 200g'), act: 'show', wait: 600 },
  ] }],
};
