// Offers and discounts 3: an offer (Catalogue › Offers: OffersPage) — applied by itself at the POS on the days and hours set.
const { group, link } = require('../_catalogue.cjs');
const form = (p) => p.getByTestId('offer-form');
const card = (p, name) => p.getByTestId('offer-row').filter({ hasText: name });
module.exports = {
  id: 'offers-3-offer', series: 'Offers and discounts', n: 3, title: 'Create an offer',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Offers”.', at: (p) => link(p, 'Offers') },
    { say: 'An offer needs no cashier: the POS applies it by itself, on the days and hours you set. “Running now” means it is on at this moment.', at: (p) => card(p, 'Soda 3 + 1 free'), act: 'show', wait: 900 },
    { say: 'Tap “+ New offer”.', at: (p) => p.getByTestId('offer-new') },
    { say: 'Name it. The cashier and the receipt show this name: “Morning bread”.', at: (p) => form(p).getByPlaceholder('Happy hour'), act: 'type', value: 'Morning bread' },
    { say: 'Choose the kind: here, a special price.', at: (p) => form(p).getByRole('button', { name: 'Special price', exact: true }) },
    { say: 'Type the special price: KES 60 instead of KES 65.', at: (p) => form(p).getByLabel(/^Special price of each item/), act: 'type', value: '60' },
    { say: 'Tap “Chosen items”: the offer is for one product.', at: (p) => form(p).getByRole('button', { name: 'Chosen items' }) },
    { say: 'Search for “bread”.', at: (p) => form(p).getByPlaceholder('Search', { exact: true }), act: 'type', value: 'bread', wait: 400 },
    { say: 'Tick “White Bread 400g”.', at: (p) => form(p).getByLabel('White Bread 400g', { exact: true }) },
    { say: 'Set the hours: from 06:00…', at: (p) => form(p).getByLabel('From time'), act: 'show', then: (p) => form(p).getByLabel('From time').fill('06:00') },
    { say: '…to 09:00.', at: (p) => form(p).getByLabel('To time'), act: 'show', then: (p) => form(p).getByLabel('To time').fill('09:00') },
    { say: 'And the days: Monday to Friday. Leave the days empty for every day.', at: (p) => form(p).getByRole('button', { name: 'Mon', exact: true }), act: 'show',
      then: async (p) => { for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) await form(p).getByRole('button', { name: d, exact: true }).click(); } },
    { say: 'Both branches run it; “Chosen branches” limits it to one. Tap “Save offer”.', at: (p) => p.getByTestId('offer-save') },
    { say: 'Morning bread is saved: White Bread 400g at KES 60, weekdays 06:00 to 09:00, at both branches. “Switch off” pauses it.', at: (p) => card(p, 'Morning bread'), act: 'show', wait: 900 },
  ] }],
};
