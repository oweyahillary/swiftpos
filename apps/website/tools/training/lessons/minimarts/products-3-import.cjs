// Products 3 (minimart): add products from a spreadsheet (Import / export → ImportTab). Pick a CSV (name, price, category):
// a preview lists the rows and any new categories; "Import N products" adds the new and updates the ones already there.
const path = require('path');
const { signIn } = require('../_common.cjs');
const CSV = path.join(__dirname, 'new-products.csv');
const open = async (p) => { await signIn(p); await p.getByRole('button', { name: 'Products', exact: true }).first().click(); await p.waitForTimeout(900); };
module.exports = {
  id: 'products-3-import', series: 'Products', n: 3, title: 'Add products from a spreadsheet', next: null,
  segments: [{ scenario: { role: 'manager' }, setup: open, steps: [
    { say: 'New stock in? Add many products at once from a spreadsheet. Press “Import / export”.', at: (p) => p.getByRole('button', { name: 'Import / export' }), wait: 800 },
    { say: 'Start from the template: it is your own products as a spreadsheet, ready to edit in Excel or Google Sheets.', at: (p) => p.getByRole('button', { name: /Download a template/ }), act: 'show' },
    { say: 'Each row is one product: name and price are needed; category is optional.', at: (p) => p.getByText('Columns', { exact: true }).locator('..').locator('p').nth(1), act: 'show' },
    { say: 'Add the new products as rows, change any price you want, then save the file as CSV.', at: (p) => p.getByText(/^Import .* from a spreadsheet$/).locator('..'), act: 'show', part: [0, 0.25] },
    { say: 'Press “Choose File” and pick it.', at: (p) => p.locator('input[type=file]'), act: 'show', then: (p) => p.locator('input[type=file]').setInputFiles(CSV), wait: 800 },
    { say: 'ZapTill shows what it read: 5 products, and the new category it will create.', at: (p) => p.getByText(/products ready/).locator('..'), act: 'show' },
    { say: 'Check the list, then press “Import 5 products”.', at: (p) => p.getByRole('button', { name: /^Import 5 products/ }), wait: 900 },
    { say: 'Done: 4 new products added, and the Milk 1L’s price updated. Nothing else changed.', at: (p) => p.getByText(/^Imported/).first(), act: 'show' },
    { say: 'Press “Products” to go back to the list.', at: (p) => p.getByRole('button', { name: 'Products', exact: true }).nth(1), wait: 900 },
    { say: 'The new products are in the list, at their prices. Search for one to check it.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: 'Yoghurt', wait: 600 },
    { say: 'That’s it. Change a price in the list any time; use the spreadsheet for many products at once.', at: (p) => p.locator('table').first(), act: 'show' },
  ] }],
};
