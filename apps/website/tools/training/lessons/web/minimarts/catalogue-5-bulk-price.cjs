// Products 5: Bulk price (BulkPriceEditor): a whole category at once, previewed before it is applied.
const { group, link, modal, row } = require('../_catalogue.cjs');
const m = (p) => modal(p);
const catSel = (p) => p.locator('select', { has: p.locator('option', { hasText: 'All categories' }) });
module.exports = {
  id: 'catalogue-5-bulk-price', series: 'Products', n: 5, title: 'Change many prices at once', next: 'Add a photo',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'Your supplier put up the price of drinks. To change every price in a category at once, tap “Bulk price”.', at: (p) => p.getByRole('button', { name: 'Bulk price' }), wait: 900 },
    { say: 'Choose the category: Drinks.', at: (p) => m(p).locator('select').nth(0), act: 'show', then: (p) => m(p).locator('select').nth(0).selectOption({ label: 'Drinks' }) },
    { say: 'Choose what to do. Here, add an amount to each price.', at: (p) => m(p).locator('select').nth(1), act: 'show', then: (p) => m(p).locator('select').nth(1).selectOption('plus') },
    { say: 'Type the amount: KES 10 more on every drink.', at: (p) => m(p).locator('input[type=number]'), act: 'type', value: '10' },
    { say: 'Tap “Preview”. Nothing changes yet.', at: (p) => m(p).getByRole('button', { name: 'Preview' }) },
    { say: 'Each drink, its price now and its new price. Check them.', at: (p) => m(p).locator('table'), act: 'show', wait: 600 },
    { say: 'Tap “Apply to 3”.', at: (p) => m(p).getByRole('button', { name: /^Apply to/ }) },
    { say: 'Show the Drinks category to see the new prices.', at: (p) => catSel(p), act: 'show', then: (p) => catSel(p).selectOption({ label: 'Drinks' }), wait: 700 },
    { say: 'Every drink costs KES 10 more: a Soda 500ml is now KES 90.', at: (p) => row(p, 'Soda 500ml'), act: 'show', wait: 500 },
  ] }],
};
