// Menu 3: menu sections (the categories; "Menu Sections" at a restaurant). Adds Desserts under the Main menu.
const { group, link, modal } = require('../_catalogue.cjs');
const card = (p, name) => p.locator('div.rounded-xl', { has: p.getByText(name, { exact: true }) }).last();
module.exports = {
  id: 'catalogue-3-sections', series: 'Menu', n: 3, title: 'Add a menu section', next: 'Add a menu item',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Sections”.', at: (p) => link(p, 'Menu Sections') },
    { say: 'Sections group your items: Grill, Mains, Sides, Drinks and Breakfast. They are shared by every branch.', at: (p) => card(p, 'Grill'), act: 'show', wait: 900 },
    { say: 'Each section shows the menu it is under. Change it here to move the section to another menu.', at: (p) => card(p, 'Drinks').getByTestId('category-menu'), act: 'show' },
    { say: 'To add a section, tap “+ New category”.', at: (p) => p.getByRole('button', { name: '+ New category' }) },
    { say: 'Type its name: “Desserts”.', at: (p) => modal(p).getByPlaceholder('e.g. Beverages'), act: 'type', value: 'Desserts' },
    { say: 'Pick a colour. The POS shows the section in it, so cashiers find it fast.', at: (p) => modal(p).locator('button.rounded-full').nth(5) },
    { say: 'Choose the menu it belongs to: the Main menu.', at: (p) => modal(p).locator('select'), act: 'show', then: (p) => modal(p).locator('select').selectOption({ label: 'Main menu' }) },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save' }) },
    { say: 'Desserts is added, under the Main menu. Now add its items on the “Menu Items” page.', at: (p) => card(p, 'Desserts'), act: 'show', wait: 800 },
    { say: '“Disable” hides a section from the POS without deleting its items.', at: (p) => card(p, 'Desserts').getByRole('button', { name: 'Disable' }), act: 'show' },
  ] }],
};
