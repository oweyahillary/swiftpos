// Offers and discounts 4: a set meal (Combo Meals — "Set Meals" at a restaurant: CombosPage). It sells as one item.
const { group, link, modal } = require('../_catalogue.cjs');
const m = (p) => modal(p);
const pick = (p, name) => m(p).getByRole('button', { name: new RegExp('^' + name) });
module.exports = {
  id: 'offers-4-set-meal', series: 'Offers and discounts', n: 4, title: 'Build a set meal',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Set Meals”.', at: (p) => link(p, 'Set Meals') },
    { say: 'A set meal bundles items at one fixed price. Each card shows what is in it and its price.', at: (p) => p.getByText('Choma Combo', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")]'), act: 'show', wait: 900 },
    { say: 'Tap “+ New combo”.', at: (p) => p.getByRole('button', { name: '+ New combo' }) },
    { say: 'Name it: “Pilau Lunch”.', at: (p) => m(p).getByPlaceholder(/^e\.g\. Chicken Meal Deal/), act: 'type', value: 'Pilau Lunch' },
    { say: 'Say what is in it, for the menu: pilau, kachumbari and a soda.', at: (p) => m(p).getByPlaceholder('What\'s in this combo?'), act: 'type', value: 'Pilau with kachumbari and a soda' },
    { say: 'On the right, tap each item to add it: Pilau…', at: (p) => pick(p, 'Pilau') },
    { say: '…Kachumbari…', at: (p) => pick(p, 'Kachumbari') },
    { say: '…and Soda 500ml. The − and + buttons change how many of each.', at: (p) => pick(p, 'Soda 500ml') },
    { say: 'Type the set meal’s price: KES 700. Bought one by one they cost KES 800.', at: (p) => m(p).getByPlaceholder('0.00'), act: 'type', value: '700' },
    { say: 'Put it in a section so the POS shows it there: Mains.', at: (p) => m(p).locator('select'), act: 'show', then: (p) => m(p).locator('select').selectOption({ label: 'Mains' }) },
    { say: 'Tap “Create combo”.', at: (p) => m(p).getByRole('button', { name: 'Create combo' }) },
    { say: 'Pilau Lunch is ready at KES 700. The POS sells it as one item.', at: (p) => p.getByText('Pilau Lunch', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")]'), act: 'show', wait: 900 },
  ] }],
};
