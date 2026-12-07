// Menu 4: add a menu item (Products, "Menu Items" at a restaurant): name, price, cost (the margin), section.
const { group, link, modal, row } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-4-add-item', series: 'Menu', n: 4, title: 'Add a menu item', next: 'Change a price',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”: everything you sell.', at: (p) => link(p, 'Menu Items') },
    { say: 'Each item shows its photo, its section, its price and what it costs you. The same list serves every branch.', at: (p) => row(p, 'Beef Burger'), act: 'show', wait: 900 },
    { say: 'Tap “+ New product”.', at: (p) => p.getByRole('button', { name: '+ New product' }) },
    { say: 'Type the item’s name, as the cashier and the receipt will show it: “Mandazi (2)”.', at: (p) => modal(p).getByPlaceholder('e.g. Chicken Burger'), act: 'type', value: 'Mandazi (2)' },
    { say: 'Type its price: KES 60.', at: (p) => modal(p).locator('input[type=number]').nth(0), act: 'type', value: '60' },
    { say: 'Type what it costs you to make: KES 20. ZapTill shows the margin under it.', at: (p) => modal(p).locator('input[type=number]').nth(1), act: 'type', value: '20' },
    { say: 'Choose its section: Breakfast.', at: (p) => modal(p).locator('select').first(), act: 'show', then: (p) => modal(p).locator('select').first().selectOption({ label: 'Breakfast' }) },
    { say: 'The margin: 67% of the price is yours. The rest of the form is optional.', at: (p) => modal(p).getByText(/^Margin:/), act: 'show' },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'To find an item quickly, type part of its name in the search box.', at: (p) => p.getByPlaceholder('Search menu items…'), act: 'type', value: 'mandazi', wait: 800 },
    { say: 'Mandazi (2) is on the menu at KES 60. The POS sells it after its next refresh.', at: (p) => row(p, 'Mandazi (2)'), act: 'show', wait: 600 },
  ] }],
};
