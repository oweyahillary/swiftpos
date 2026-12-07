// Offers and discounts 2: a promo code — a fixed amount off, with a minimum order, a limit and an expiry date.
const { group, link, modal, row } = require('../_catalogue.cjs');
const m = (p) => modal(p);
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
module.exports = {
  id: 'offers-2-promo-code', series: 'Offers and discounts', n: 2, title: 'Make a promo code', next: 'Create an offer',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu”, then “Discounts”.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Discounts”.', at: (p) => link(p, 'Discounts') },
    { say: 'A promo code is a discount the customer must tell the cashier, like ACME15 for Acme Offices’ staff.', at: (p) => row(p, 'Acme Offices lunch'), act: 'show', wait: 900 },
    { say: 'Tap “+ New Discount”.', at: (p) => p.getByRole('button', { name: '+ New Discount' }) },
    { say: 'Name it: “Lunch club”.', at: (p) => m(p).getByPlaceholder('e.g. Happy Hour 20%'), act: 'type', value: 'Lunch club' },
    { say: 'Choose “Fixed (KES)”: an amount off, not a percentage.', at: (p) => m(p).locator('select').first(), act: 'show', then: (p) => m(p).locator('select').first().selectOption('fixed') },
    { say: 'Type the amount: KES 200.', at: (p) => m(p).getByPlaceholder('0.00'), act: 'type', value: '200' },
    { say: 'Type the code: LUNCH200. Capital letters are made for you.', at: (p) => m(p).getByPlaceholder('e.g. SAVE20'), act: 'type', value: 'LUNCH200' },
    { say: 'Only on a bill of KES 1,500 or more…', at: (p) => m(p).getByPlaceholder('0', { exact: true }), act: 'type', value: '1500' },
    { say: '…and at most 50 times in all.', at: (p) => m(p).getByPlaceholder('Unlimited'), act: 'type', value: '50' },
    { say: 'Choose the last day it works. After it, the code is refused.', at: (p) => m(p).locator('input[type=date]'), act: 'show', then: (p) => m(p).locator('input[type=date]').fill(inDays(30)) },
    { say: 'Tap “Save Discount”.', at: (p) => m(p).getByRole('button', { name: 'Save Discount' }) },
    { say: 'Lunch club: KES 200 off with code LUNCH200, 0 of 50 used so far, and its expiry date.', at: (p) => row(p, 'Lunch club'), act: 'show', wait: 800 },
  ] }],
};
