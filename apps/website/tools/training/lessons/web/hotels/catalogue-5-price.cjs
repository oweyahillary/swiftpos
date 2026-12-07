// Menu 5: change one price in the list itself (ProductsPage inline price: saved on Enter, "<item> → KES <price>").
const { group, link, row } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-5-price', series: 'Menu', n: 5, title: 'Change a price', next: 'Change many prices at once',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'Search for the item. Here, “pilau”.', at: (p) => p.getByPlaceholder('Search menu items…'), act: 'type', value: 'pilau', wait: 900 },
    { say: 'Pilau sells at KES 550. Tap the price to change it.', at: (p) => row(p, 'Pilau').getByTitle('Click to edit price') },
    { say: 'Type the new price: KES 600.', at: (p) => row(p, 'Pilau').locator('input[type=number]'), act: 'type', value: '600' },
    { say: 'Press Enter to save it.', at: (p) => row(p, 'Pilau').locator('input[type=number]'), act: 'show', then: (p) => p.keyboard.press('Enter'), wait: 300 },
    { say: 'ZapTill says what it saved: Pilau now costs KES 600.', at: (p) => p.getByText(/^Pilau → KES/), act: 'show' },
    { say: 'The new price is in the list, for every branch. Each POS sells at it after its next refresh.', at: (p) => row(p, 'Pilau'), act: 'show' },
  ] }],
};
