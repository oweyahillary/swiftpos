// Offers and discounts 1: a discount the cashier chooses at the POS (Catalogue › Discounts: DiscountsPage).
const { group, link, modal, row } = require('../_catalogue.cjs');
const m = (p) => modal(p);
module.exports = {
  id: 'offers-1-discount', series: 'Offers and discounts', n: 1, title: 'Create a discount', next: 'Make a promo code',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Discounts”.', at: (p) => link(p, 'Discounts') },
    { say: 'Your discounts, for both branches: the value, any promo code, how often each was used and when it expires.', at: (p) => p.locator('table'), act: 'show', wait: 900 },
    { say: 'Staff discount is 5% off the whole order. It has been used 88 times.', at: (p) => row(p, 'Staff discount'), act: 'show' },
    { say: 'To add one, tap “+ New Discount”.', at: (p) => p.getByRole('button', { name: '+ New Discount' }) },
    { say: 'Give it a name the cashier will recognise: “Senior citizen”.', at: (p) => m(p).getByPlaceholder('e.g. Happy Hour 20%'), act: 'type', value: 'Senior citizen' },
    { say: 'Leave the type on “Percentage” and type the value: 5, for 5% off.', at: (p) => m(p).getByPlaceholder('0–100'), act: 'type', value: '5' },
    { say: '“Applies To”: the entire order, or each item. Leave “Entire Order”.', at: (p) => m(p).locator('select').nth(1), act: 'show' },
    { say: 'Leave the promo code empty: the cashier picks this discount from the list at the POS.', at: (p) => m(p).getByPlaceholder('e.g. SAVE20'), act: 'show' },
    { say: 'Tap “Save Discount”.', at: (p) => m(p).getByRole('button', { name: 'Save Discount' }) },
    { say: 'Senior citizen is on the list, 5% off, active. Tap “Active” any time to switch it off.', at: (p) => row(p, 'Senior citizen'), act: 'show', wait: 800 },
  ] }],
};
