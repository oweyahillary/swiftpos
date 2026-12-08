// Menu 11: Menu upload (MenuUpload, apps/dashboard): one workbook. First the workbook itself (new-menu-items.xlsx, drawn by
// ../../../spreadsheet.cjs) with what each column means, then the upload.
// What the captions say is what the web app and the server accept: MenuUpload reads a tab whose name holds "product",
// column names from row 1 (any case, spaces as _); POST /api/products/bulk (server lib/productImport buildProductPatch)
// matches a row to a product by barcode, plu_code, then name (importKey: case and spaces ignored) and updates it; a new
// product needs a name and a price (a number 0 or more); an empty cell leaves that detail alone and DELETE clears a
// description or cost; a category it does not have yet is created; cost_price is saved only with the menu.costs_edit
// right; `menu` puts the row's category in that menu (created if new; one menu per category).
const path = require('path');
const { group, link, row } = require('../_catalogue.cjs');
const XLSX = path.join(__dirname, 'new-menu-items.xlsx');
const up = (p) => p.locator('div.fixed.inset-0', { hasText: 'One workbook' });
const col = (name) => (p) => p.locator(`[data-col="${name}"]`);
module.exports = {
  id: 'catalogue-11-upload', series: 'Menu', n: 11, title: 'Add items from a spreadsheet',
  segments: [
    { path: '/dashboard', scenario: { as: 'owner' }, steps: [
      { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
      { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
      { say: 'Many items at once? Tap “Menu upload”.', at: (p) => p.getByRole('button', { name: 'Menu upload' }), wait: 900 },
      { say: 'Start from the template: tap “↓ Template” for a workbook to fill in Excel. Here is one, filled in.', at: (p) => up(p).getByRole('button', { name: '↓ Template' }), act: 'show', wait: 800 },
    ] },
    { sheet: XLSX, steps: [
      { say: 'This is the workbook. ZapTill reads its Products tab: the column names in row 1, one item on each row.', at: (p) => p.locator('[data-part="tabs"] .on'), act: 'show', wait: 300 },
      { say: 'name: the item, as the POS shows it. Required. A name already on the menu, like Chicken Wings, updates that item.', at: col('name'), act: 'show' },
      { say: 'category: its menu section. Optional. A section you don’t have yet, like Desserts, is created.', at: col('category'), act: 'show' },
      { say: 'price: the selling price, a plain number. Needed for a new item; left empty, an item already there keeps its price.', at: col('price'), act: 'show' },
      { say: 'cost_price: what one costs you, for the profit reports. Optional; saved only for someone allowed to edit costs.', at: col('cost_price'), act: 'show' },
      { say: 'description: a short line about the item. Optional. An empty cell changes nothing; the word DELETE clears it.', at: col('description'), act: 'show' },
      { say: 'menu: the menu the section belongs to, like Main menu. Optional; a new menu is created, and empty leaves it as it is.', at: col('menu'), act: 'show' },
      { say: 'The template has more columns and tabs, for barcodes, tax, choices and recipes. Fill in only what you need.', act: 'show' },
    ] },
    { path: '/dashboard', scenario: { as: 'owner' },
      setup: async (p) => { await group(p, 'Menu').click(); await p.waitForTimeout(500); await link(p, 'Menu Items').click(); await p.waitForTimeout(900);
        await p.getByRole('button', { name: 'Menu upload' }).click(); await p.waitForTimeout(800); },
      steps: [
      { say: 'Back in Menu upload, tap here and choose your filled-in workbook.', at: (p) => up(p).getByRole('button', { name: /Choose an \.xlsx workbook/ }), act: 'show',
        then: (p) => up(p).locator('input[type=file]').setInputFiles(XLSX), wait: 300 },
      { say: 'ZapTill checks it first: 4 rows on the Products tab, nothing to fix.', at: (p) => up(p).locator('table'), act: 'show', wait: 800 },
      { say: 'Tap “Apply 4 rows”.', at: (p) => up(p).getByRole('button', { name: /^Apply 4 rows/ }) },
      { say: '3 items added and 1 updated: Chicken Wings was already on the menu, so its row changed it instead of adding it twice.', at: (p) => up(p).getByTestId('upload-counts'), act: 'show', wait: 900 },
      { say: 'The new items are named, and the new Desserts section went into the Main menu.', at: (p) => up(p).getByTestId('upload-new-names'), act: 'show' },
      { say: 'Tap “Close”.', at: (p) => up(p).getByRole('button', { name: 'Close' }) },
      { say: 'The new items are on the list, ready to sell.', at: (p) => row(p, 'Fruit Salad'), act: 'show', wait: 700 },
    ] },
  ],
};
