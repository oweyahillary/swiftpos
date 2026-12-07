// Offers and discounts 3: an offer (Menu › Offers: OffersPage) — applied by itself at the POS on the days and hours set.
const { group, link } = require('../_catalogue.cjs');
const form = (p) => p.getByTestId('offer-form');
const card = (p, name) => p.getByTestId('offer-row').filter({ hasText: name });
module.exports = {
  id: 'offers-3-offer', series: 'Offers and discounts', n: 3, title: 'Create an offer', next: 'Build a set meal',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Offers”.', at: (p) => link(p, 'Offers') },
    { say: 'An offer needs no cashier: the POS applies it by itself, on the days and hours you set. “Running now” means it is on at this moment.', at: (p) => card(p, 'Chapati 2 + 1 free'), act: 'show', wait: 900 },
    { say: 'Tap “+ New offer”.', at: (p) => p.getByTestId('offer-new') },
    { say: 'Name it. The cashier and the receipt show this name: “Lunch special”.', at: (p) => form(p).getByPlaceholder('Happy hour'), act: 'type', value: 'Lunch special' },
    { say: 'Choose the kind: here, a special price.', at: (p) => form(p).getByRole('button', { name: 'Special price', exact: true }) },
    { say: 'Type the special price: KES 450 instead of KES 550.', at: (p) => form(p).getByLabel(/^Special price of each item/), act: 'type', value: '450' },
    { say: 'Tap “Chosen items” and tick the Pilau.', at: (p) => form(p).getByRole('button', { name: 'Chosen items' }) },
    { say: 'Tick “Pilau”.', at: (p) => form(p).getByLabel('Pilau', { exact: true }) },
    { say: 'Set the hours: from 12:00…', at: (p) => form(p).getByLabel('From time'), act: 'show', then: (p) => form(p).getByLabel('From time').fill('12:00') },
    { say: '…to 14:00.', at: (p) => form(p).getByLabel('To time'), act: 'show', then: (p) => form(p).getByLabel('To time').fill('14:00') },
    { say: 'And the days: Monday to Friday. Leave the days empty for every day.', at: (p) => form(p).getByRole('button', { name: 'Mon', exact: true }), act: 'show',
      then: async (p) => { for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) await form(p).getByRole('button', { name: d, exact: true }).click(); } },
    { say: 'Every branch runs it; “Chosen branches” limits it to some. Tap “Save offer”.', at: (p) => p.getByTestId('offer-save') },
    { say: 'Lunch special is saved: Pilau at KES 450, weekdays 12:00 to 14:00, at every branch. “Switch off” pauses it.', at: (p) => card(p, 'Lunch special'), act: 'show', wait: 900 },
  ] }],
};
