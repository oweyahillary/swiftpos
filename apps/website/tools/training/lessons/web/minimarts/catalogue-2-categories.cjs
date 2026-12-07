// Products 2: categories (Catalogue › Categories). Adds Cleaning under the Household department.
const { group, link, modal } = require('../_catalogue.cjs');
const card = (p, name) => p.locator('div.rounded-xl', { has: p.getByText(name, { exact: true }) }).last();
module.exports = {
  id: 'catalogue-2-categories', series: 'Products', n: 2, title: 'Add a category', next: 'Add a product',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Categories”.', at: (p) => link(p, 'Categories') },
    { say: 'Categories group your products: Dairy and eggs, Bakery, Butchery, Fresh produce and more. They are shared by both branches.', at: (p) => card(p, 'Dairy and eggs'), act: 'show', wait: 900 },
    { say: 'Each category shows the department it is under. Change it here to move the category to another department.', at: (p) => card(p, 'Drinks').getByTestId('category-menu'), act: 'show' },
    { say: 'To add a category, tap “+ New category”.', at: (p) => p.getByRole('button', { name: '+ New category' }) },
    { say: 'Type its name: “Cleaning”.', at: (p) => modal(p).getByPlaceholder('e.g. Beverages'), act: 'type', value: 'Cleaning' },
    { say: 'Pick a colour. The POS shows the category in it, so cashiers find it fast.', at: (p) => modal(p).locator('button.rounded-full').nth(1) },
    { say: 'Choose its department: Household.', at: (p) => modal(p).locator('select'), act: 'show', then: (p) => modal(p).locator('select').selectOption({ label: 'Household' }) },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save' }) },
    { say: 'Cleaning is added, under Household. Now add its products on the “Products” page.', at: (p) => card(p, 'Cleaning'), act: 'show', wait: 800 },
    { say: '“Disable” hides a category from the POS without deleting its products.', at: (p) => card(p, 'Cleaning').getByRole('button', { name: 'Disable' }), act: 'show' },
  ] }],
};
