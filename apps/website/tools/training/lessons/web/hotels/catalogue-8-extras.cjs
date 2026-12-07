// Menu 8: choices and extras (Variants on an item's line: the "Variants & Modifiers" drawer). Adds a dip to the wings.
const { group, link, row } = require('../_catalogue.cjs');
const drawer = (p) => p.locator('div.fixed.right-0');
const dips = (p) => drawer(p).locator('div.rounded-xl', { hasText: 'Dips' });
module.exports = {
  id: 'catalogue-8-extras', series: 'Menu', n: 8, title: 'Choices and extras', next: 'Add a size or a choice',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'A purple “Modifiers” tag means the item has extras the customer can add. Tap “Variants” on the Chicken Wings line.', at: (p) => row(p, 'Chicken Wings').getByRole('button', { name: 'Variants', exact: true }), wait: 900 },
    { say: 'Two kinds: variants change the item’s price (a size, for example); the customer picks one.', at: (p) => drawer(p).getByText('Variants change the base price', { exact: false }), act: 'show', wait: 700 },
    { say: 'Modifiers are extras with their own price; the customer can pick several.', at: (p) => drawer(p).getByText('Modifiers are add-ons', { exact: false }), act: 'show' },
    { say: 'The wings have a “Dips” group: Garlic and Peri-peri, KES 50 each.', at: (p) => dips(p), act: 'show' },
    { say: 'To add a dip, tap “+ Add option” under the group.', at: (p) => dips(p).getByRole('button', { name: '+ Add option' }) },
    { say: 'Type its name: “Honey chilli”.', at: (p) => dips(p).getByPlaceholder('Option name'), act: 'type', value: 'Honey chilli' },
    { say: 'Type its price: KES 60.', at: (p) => dips(p).getByPlaceholder('0'), act: 'type', value: '60' },
    { say: 'Tap “Add”.', at: (p) => dips(p).getByRole('button', { name: 'Add', exact: true }) },
    { say: 'Honey chilli is on the list. The cashier sees it when selling the wings and adds KES 60 for it.', at: (p) => dips(p).getByText('Honey chilli').locator('..'), act: 'show', wait: 700 },
  ] }],
};
