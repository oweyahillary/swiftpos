// Products 1: the departments (Catalogue › Departments; the menus table, named for a shop). Adds a Baby care department.
const { group, link } = require('../_catalogue.cjs');
const list = (p) => p.getByTestId('menus-list');
module.exports = {
  id: 'catalogue-1-departments', series: 'Products', n: 1, title: 'Add a department', next: 'Add a category',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Everything you sell is under “Catalogue” on the left. Tap it to open it.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Departments”.', at: (p) => link(p, 'Departments'), wait: 400 },
    { say: 'A department groups your categories: Groceries, Beverages, Household and Personal care. The POS shows each department as a tab across the top.', at: (p) => list(p), act: 'show', wait: 900 },
    { say: 'Each line shows how many categories the department holds.', at: (p) => list(p).locator('> div').first(), act: 'show' },
    { say: 'To add a department, type its name. Here, “Baby care”.', at: (p) => p.getByPlaceholder(/^New department/), act: 'type', value: 'Baby care' },
    { say: 'You can give it an icon too, to make the tab easy to spot.', at: (p) => p.getByLabel('Icon'), act: 'type', value: '🍼' },
    { say: 'Tap “+ Add department”.', at: (p) => p.getByRole('button', { name: '+ Add department' }) },
    { say: 'Baby care is now on the list, with no categories yet.', at: (p) => list(p).locator('> div', { hasText: 'Baby care' }), act: 'show', wait: 700 },
    { say: 'The arrows move a department up or down: the POS shows the tabs in this order.', at: (p) => p.getByRole('button', { name: 'Move Baby care up' }), act: 'show' },
    { say: 'To fill it, put categories under it on the “Categories” page. “Switch off” hides a department from the POS without deleting it.', at: (p) => list(p).locator('> div', { hasText: 'Baby care' }).getByRole('button', { name: 'Switch off' }), act: 'show' },
  ] }],
};
