// Offers and discounts 2: a promo code — a fixed amount off, with a minimum order, a limit and an expiry date.
const { group, link, modal, row } = require('../_catalogue.cjs');
const m = (p) => modal(p);
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
module.exports = {
  id: 'offers-2-promo-code', series: 'Offers and discounts', n: 2, title: 'Make a promo code', next: 'Create an offer',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Discounts”.', at: (p) => link(p, 'Discounts') },
    { say: 'A promo code is a discount the customer must tell the cashier, like STMARYS7 for St. Mary’s School kitchen.', at: (p) => row(p, 'St. Mary’s School kitchen'), act: 'show', wait: 900 },
    { say: 'Tap “+ New Discount”.', at: (p) => p.getByRole('button', { name: '+ New Discount' }) },
    { say: 'Name it: “Back to school”.', at: (p) => m(p).getByPlaceholder('e.g. Happy Hour 20%'), act: 'type', value: 'Back to school' },
    { say: 'Choose “Fixed (KES)”: an amount off, not a percentage.', at: (p) => m(p).locator('select').first(), act: 'show', then: (p) => m(p).locator('select').first().selectOption('fixed') },
    { say: 'Type the amount: KES 100.', at: (p) => m(p).getByPlaceholder('0.00'), act: 'type', value: '100' },
    { say: 'Type the code: SCHOOL100. Capital letters are made for you.', at: (p) => m(p).getByPlaceholder('e.g. SAVE20'), act: 'type', value: 'SCHOOL100' },
    { say: 'Only on a bill of KES 2,000 or more…', at: (p) => m(p).getByPlaceholder('0', { exact: true }), act: 'type', value: '2000' },
    { say: '…and at most 100 times in all.', at: (p) => m(p).getByPlaceholder('Unlimited'), act: 'type', value: '100' },
    { say: 'Choose the last day it works. After it, the code is refused.', at: (p) => m(p).locator('input[type=date]'), act: 'show', then: (p) => m(p).locator('input[type=date]').fill(inDays(30)) },
    { say: 'Tap “Save Discount”.', at: (p) => m(p).getByRole('button', { name: 'Save Discount' }) },
    { say: 'Back to school: KES 100 off with code SCHOOL100, 0 of 100 used so far, and its expiry date.', at: (p) => row(p, 'Back to school'), act: 'show', wait: 800 },
  ] }],
};
