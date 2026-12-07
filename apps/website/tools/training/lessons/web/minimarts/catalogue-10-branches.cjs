// Products 10: per-branch list (A625): the "Available at" buttons on a product's form, for a business with several branches.
const { group, link, row, modal } = require('../_catalogue.cjs');
const at = (p) => modal(p).getByTestId('available-at');
const edit = (p, name) => row(p, name).getByRole('button', { name: 'Edit', exact: true });
module.exports = {
  id: 'catalogue-10-branches', series: 'Products', n: 10, title: 'Choose the branches that sell a product', next: 'Add products from a spreadsheet',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'Githurai does not stock the brown bread. Find it.', at: (p) => p.getByPlaceholder('Search products…'), act: 'type', value: 'brown', wait: 900 },
    { say: 'Tap “Edit” on its line.', at: (p) => edit(p, 'Brown Bread 600g') },
    { say: '“Available at” lists your branches. A lit branch sells the product; right now both do.', at: (p) => at(p), act: 'show', wait: 600 },
    { say: 'Tap “Githurai” to take it off that branch’s POS.', at: (p) => at(p).getByRole('button', { name: 'Githurai' }) },
    { say: 'Githurai is crossed out: “Off 1 branch”. Tap it again any time to put it back.', at: (p) => at(p), act: 'show' },
    { say: 'Tap “Save”.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'Githurai’s POS no longer shows the brown bread; Kahawa West still sells it. Open it again to check.', at: (p) => edit(p, 'Brown Bread 600g'), wait: 800 },
    { say: 'Saved: on at Kahawa West, off at Githurai. The price and everything else stay the same for both.', at: (p) => at(p), act: 'show', wait: 600 },
  ] }],
};
