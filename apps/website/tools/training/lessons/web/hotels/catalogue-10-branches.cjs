// Menu 10: per-branch menu (A625): the "Available at" buttons on an item's form, for a business with several branches.
const { group, link, row, modal } = require('../_catalogue.cjs');
const at = (p) => modal(p).getByTestId('available-at');
const edit = (p, name) => row(p, name).getByRole('button', { name: 'Edit', exact: true });
module.exports = {
  id: 'catalogue-10-branches', series: 'Menu', n: 10, title: 'Choose the branches that sell an item', next: 'Add items from a spreadsheet',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'Westlands has no charcoal grill for whole chickens. Find the Half Chicken.', at: (p) => p.getByPlaceholder('Search menu items…'), act: 'type', value: 'half', wait: 900 },
    { say: 'Tap “Edit” on its line.', at: (p) => edit(p, 'Half Chicken') },
    { say: '“Available at” lists your branches. A lit branch sells the item; right now both do.', at: (p) => at(p), act: 'show', wait: 600 },
    { say: 'Tap “Westlands” to take the item off its menu.', at: (p) => at(p).getByRole('button', { name: 'Westlands' }) },
    { say: 'Westlands is crossed out: “Off 1 branch”. Tap it again any time to put it back.', at: (p) => at(p), act: 'show' },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'Westlands’ POS no longer shows the Half Chicken; Ngong Road still sells it. Open it again to check.', at: (p) => edit(p, 'Half Chicken'), wait: 800 },
    { say: 'Saved: on at Ngong Road, off at Westlands. The price and everything else stay the same for both.', at: (p) => at(p), act: 'show', wait: 600 },
  ] }],
};
