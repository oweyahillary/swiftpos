// Menu 6: Bulk price (BulkPriceEditor): a whole section at once, previewed before it is applied.
const { group, link, modal, row } = require('../_catalogue.cjs');
const m = (p) => modal(p);
const catSel = (p) => p.locator('select', { has: p.locator('option', { hasText: 'All categories' }) });
module.exports = {
  id: 'catalogue-6-bulk-price', series: 'Menu', n: 6, title: 'Change many prices at once', next: 'Add a photo',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'To change every price in a section at once, tap “Bulk price”.', at: (p) => p.getByRole('button', { name: 'Bulk price' }), wait: 900 },
    { say: 'Choose the section: Drinks.', at: (p) => m(p).locator('select').nth(0), act: 'show', then: (p) => m(p).locator('select').nth(0).selectOption({ label: 'Drinks' }) },
    { say: 'Choose what to do. Here, add an amount to each price.', at: (p) => m(p).locator('select').nth(1), act: 'show', then: (p) => m(p).locator('select').nth(1).selectOption('plus') },
    { say: 'Type the amount: KES 20 more on every drink.', at: (p) => m(p).locator('input[type=number]'), act: 'type', value: '20' },
    { say: 'Tap “Preview”. Nothing changes yet.', at: (p) => m(p).getByRole('button', { name: 'Preview' }) },
    { say: 'Each drink, its price now and its new price. Check them.', at: (p) => m(p).locator('table'), act: 'show', wait: 600 },
    { say: 'Tap “Apply to 4”.', at: (p) => m(p).getByRole('button', { name: /^Apply to/ }) },
    { say: 'Show the Drinks section to see the new prices.', at: (p) => catSel(p), act: 'show', then: (p) => catSel(p).selectOption({ label: 'Drinks' }), wait: 700 },
    { say: 'Every drink costs KES 20 more: a Soda 500ml is now KES 120.', at: (p) => row(p, 'Soda 500ml'), act: 'show', wait: 500 },
  ] }],
};
