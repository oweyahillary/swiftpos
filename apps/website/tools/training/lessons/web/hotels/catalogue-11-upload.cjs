// Menu 11: Menu upload (MenuUpload): one workbook; items matched by name are updated, new ones added.
const path = require('path');
const { group, link, row } = require('../_catalogue.cjs');
const up = (p) => p.locator('div.fixed.inset-0', { hasText: 'One workbook' });
module.exports = {
  id: 'catalogue-11-upload', series: 'Menu', n: 11, title: 'Add items from a spreadsheet',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'Many items at once? Tap “Menu upload”.', at: (p) => p.getByRole('button', { name: 'Menu upload' }), wait: 900 },
    { say: 'Start from the template: tap “↓ Template” and fill it in Excel. One row per item: name, section, price, cost.', at: (p) => up(p).getByRole('button', { name: '↓ Template' }), act: 'show', wait: 800 },
    { say: 'Tap here and choose your filled-in workbook.', at: (p) => up(p).getByRole('button', { name: /Choose an \.xlsx workbook/ }), act: 'show',
      then: (p) => up(p).locator('input[type=file]').setInputFiles(path.join(__dirname, 'new-menu-items.xlsx')), wait: 300 },
    { say: 'ZapTill checks it first: 4 rows on the Products tab, nothing to fix.', at: (p) => up(p).locator('table'), act: 'show', wait: 800 },
    { say: 'Tap “Apply 4 rows”.', at: (p) => up(p).getByRole('button', { name: /^Apply 4 rows/ }) },
    { say: '3 items added and 1 updated: Chicken Wings was already on the menu, so its row changed it instead of adding it twice.', at: (p) => up(p).getByTestId('upload-counts'), act: 'show', wait: 900 },
    { say: 'The new items are named, and the new Desserts section went into the Main menu.', at: (p) => up(p).getByTestId('upload-new-names'), act: 'show' },
    { say: 'Tap “Close”.', at: (p) => up(p).getByRole('button', { name: 'Close' }) },
    { say: 'The new items are on the list, ready to sell.', at: (p) => row(p, 'Fruit Salad'), act: 'show', wait: 700 },
  ] }],
};
