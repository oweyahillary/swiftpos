// Menu 4: add items from a spreadsheet (Import / export → ImportTab, apps/desktop ManageTabs.tsx). First the spreadsheet
// itself (new-menu-items.csv, drawn by ../../spreadsheet.cjs) with what each column means, then the upload.
// What the captions say is what the POS accepts: lib/csv.ts reads the file (column names in row 1, any case); ImportTab
// needs name and price (a number 0 or more, else the row is skipped), creates a category it does not have yet (names
// compared without case) and sends name, price, category and description to POST /api/products/bulk, which updates a
// product of the same name (server lib/productImport importKey) instead of adding a second one.
const path = require('path');
const { signIn } = require('../_common.cjs');
const CSV = path.join(__dirname, 'new-menu-items.csv');
const menu = async (p) => { await signIn(p); await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.waitForTimeout(900); };
const col = (name) => (p) => p.locator(`[data-col="${name}"]`);
module.exports = {
  id: 'menu-4-import', series: 'Menu', n: 4, title: 'Add items from a spreadsheet', next: null,
  segments: [
    { scenario: { role: 'manager' }, setup: menu, steps: [
      { say: 'To add many items at once, use a spreadsheet. On the Menu screen, press “Import / export”.', at: (p) => p.getByRole('button', { name: 'Import / export' }), wait: 800 },
      { say: 'Start from the template: it is your own menu as a spreadsheet, ready to edit in Excel or Google Sheets.', at: (p) => p.getByRole('button', { name: /Download a template/ }), act: 'show' },
      { say: 'Here is what goes in it. Let’s open a spreadsheet of new items and read it column by column.', at: (p) => p.getByText('Columns', { exact: true }).locator('..').locator('p').nth(1), act: 'show' },
    ] },
    { sheet: CSV, steps: [
      { say: 'This is the spreadsheet. Row 1 holds the column names; every row under it is one item.', at: (p) => p.locator('[data-row="1"]'), act: 'show', wait: 300 },
      { say: 'name: the item, as the POS will show it. Required: a row with no name is skipped.', at: col('name'), act: 'show' },
      { say: 'price: what the customer pays, as a plain number like 200, with no KES and no commas. Required.', at: col('price'), act: 'show' },
      { say: 'category: the menu section, like Breakfast. Optional. A section you don’t have yet, like Kids, is created for you.', at: col('category'), act: 'show' },
      { say: 'description: a short line about the item. Optional: leave the cell empty when there is none.', at: col('description'), act: 'show' },
      { say: 'Masala Tea is already on the menu, so this row changes its price to 130 instead of adding it twice.', at: (p) => p.locator('[data-row="6"]'), act: 'show' },
      { say: 'The template has more columns, for the kitchen, choices and add-ons. Leave any you don’t need empty.', act: 'show' },
      { say: 'Save it as CSV: in Excel, File, Save As, then choose CSV.', at: (p) => p.locator('[data-part="file"]'), act: 'show' },
    ] },
    { scenario: { role: 'manager' }, setup: async (p) => { await menu(p); await p.getByRole('button', { name: 'Import / export' }).click(); await p.waitForTimeout(800); }, steps: [
      { say: 'Back on the POS, press “Choose File” and pick it.', at: (p) => p.locator('input[type=file]'), act: 'show', then: (p) => p.locator('input[type=file]').setInputFiles(CSV), wait: 600 },
      { say: 'ZapTill shows what it read: 5 items, and the new category it will create.', at: (p) => p.getByText(/products ready/).locator('..'), act: 'show' },
      { say: 'Check the list, then press “Import 5 products”.', at: (p) => p.getByRole('button', { name: /^Import 5 products/ }), wait: 900 },
      { say: 'Done: 4 new items added, and the Masala Tea’s price updated. Nothing else on the menu changed.', at: (p) => p.getByText(/^Imported/).first(), act: 'show' },
      { say: 'Press “Menu” to go back to the list.', at: (p) => p.getByRole('button', { name: 'Menu', exact: true }).nth(1), wait: 900 },
      { say: 'The new items are on the menu, at their prices. Search for one to check it.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: 'Rolex', wait: 600 },
      { say: 'That’s it. Change a price in the list any time; use the spreadsheet for many items at once.', at: (p) => p.locator('table').first(), act: 'show' },
    ] },
  ],
};
