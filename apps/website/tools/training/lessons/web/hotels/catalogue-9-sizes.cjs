// Menu 9: a new variant group (AddGroupModal, mode variant): Passion Juice in a glass or a jug.
const { group, link, row, modal } = require('../_catalogue.cjs');
const drawer = (p) => p.locator('div.fixed.right-0');
const opt = (p, i) => modal(p).getByPlaceholder('e.g. Large').nth(i);
const price = (p, i) => opt(p, i).locator('xpath=..').locator('input[type=number]');
module.exports = {
  id: 'catalogue-9-sizes', series: 'Menu', n: 9, title: 'Add a size or a choice', next: 'Choose the branches that sell an item',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'Passion Juice comes in a glass or a jug. Tap “Variants” on its line.', at: (p) => row(p, 'Passion Juice').getByRole('button', { name: 'Variants', exact: true }), wait: 900 },
    { say: 'It has no variant groups yet. Tap “+ Add group” next to “Variant groups”.', at: (p) => drawer(p).getByRole('button', { name: '+ Add group' }).first(), wait: 700 },
    { say: 'Name the group: “Size”.', at: (p) => modal(p).getByPlaceholder('e.g. Size'), act: 'type', value: 'Size' },
    { say: 'The first option is the one the price already pays for: “Glass”, at 0.', at: (p) => opt(p, 0), act: 'type', value: 'Glass' },
    { say: 'Tap “+ Add option” for the next one.', at: (p) => modal(p).getByRole('button', { name: '+ Add option' }) },
    { say: 'Type “Jug”…', at: (p) => opt(p, 1), act: 'type', value: 'Jug' },
    { say: '…and what it costs more than a glass: KES 350.', at: (p) => price(p, 1), act: 'type', value: '350' },
    { say: 'Tap “Save group”.', at: (p) => modal(p).getByRole('button', { name: 'Save group' }) },
    { say: 'Size is saved: a glass is included, a jug is KES 350 more. The cashier picks one each time the juice is sold.', at: (p) => drawer(p).locator('div.rounded-xl', { hasText: 'Jug' }), act: 'show', wait: 800 },
  ] }],
};
