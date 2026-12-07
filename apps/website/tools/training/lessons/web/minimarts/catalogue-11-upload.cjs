// Products 11: Product upload (MenuUpload): one workbook; products matched by name are updated, new ones added.
const path = require('path');
const { group, link, row } = require('../_catalogue.cjs');
const up = (p) => p.locator('div.fixed.inset-0', { hasText: 'One workbook' });
module.exports = {
  id: 'catalogue-11-upload', series: 'Products', n: 11, title: 'Add products from a spreadsheet',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'Many products at once? Tap “Product upload”.', at: (p) => p.getByRole('button', { name: 'Product upload' }), wait: 900 },
    { say: 'Start from the template: tap “↓ Template” and fill it in Excel. One row per product: name, category, price, cost.', at: (p) => up(p).getByRole('button', { name: '↓ Template' }), act: 'show', wait: 800 },
    { say: 'Tap here and choose your filled-in workbook.', at: (p) => up(p).getByRole('button', { name: /Choose an \.xlsx workbook/ }), act: 'show',
      then: (p) => up(p).locator('input[type=file]').setInputFiles(path.join(__dirname, 'new-products.xlsx')), wait: 300 },
    { say: 'ZapTill checks it first: 4 rows on the Products tab, nothing to fix.', at: (p) => up(p).locator('table'), act: 'show', wait: 800 },
    { say: 'Tap “Apply 4 rows”.', at: (p) => up(p).getByRole('button', { name: /^Apply 4 rows/ }) },
    { say: '3 products added and 1 updated: Sugar 1kg was already on the list, so its row changed its price instead of adding it twice.', at: (p) => up(p).getByTestId('upload-counts'), act: 'show', wait: 900 },
    { say: 'The new products are named, and their new categories went into their departments.', at: (p) => up(p).getByTestId('upload-new-names'), act: 'show' },
    { say: 'Tap “Close”.', at: (p) => up(p).getByRole('button', { name: 'Close' }) },
    { say: 'The new products are on the list, ready to sell.', at: (p) => row(p, 'Washing Powder 1kg'), act: 'show', wait: 700 },
  ] }],
};
