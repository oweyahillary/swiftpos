// Menu 4: add items from a spreadsheet (Import / export → ImportTab). Pick a CSV (name, price, category, description):
// a preview lists the rows and any new categories; "Import N products" adds the new and updates the ones already there.
const path = require('path');
const { signIn } = require('../_common.cjs');
const CSV = path.join(__dirname, 'new-menu-items.csv');
module.exports = {
  id: 'menu-4-import', series: 'Menu', n: 4, title: 'Add items from a spreadsheet', next: null,
  segments: [{ scenario: { role: 'manager' }, setup: async (p) => { await signIn(p); await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.waitForTimeout(900); }, steps: [
    { say: 'To add many items at once, use a spreadsheet. On the Menu screen, press “Import / export”.', at: (p) => p.getByRole('button', { name: 'Import / export' }), wait: 800 },
    { say: 'Start from the template: it is your own menu as a spreadsheet, ready to edit in Excel or Google Sheets.', at: (p) => p.getByRole('button', { name: /Download a template/ }), act: 'show' },
    { say: 'Each row is one item: name and price are needed; category and description are optional.', at: (p) => p.getByText('Columns', { exact: true }).locator('..').locator('p').nth(1), act: 'show' },
    { say: 'Add your new items as rows, change any price you want, then save the file as CSV.', at: (p) => p.getByText('Import menu from a spreadsheet', { exact: true }).locator('..'), act: 'show', part: [0, 0.25] },
    { say: 'Press “Choose File” and pick it.', at: (p) => p.locator('input[type=file]'), act: 'show', then: (p) => p.locator('input[type=file]').setInputFiles(CSV), wait: 800 },
    { say: 'ZapTill shows what it read: 5 items, and the new category it will create.', at: (p) => p.getByText(/products ready/).locator('..'), act: 'show' },
    { say: 'Check the list, then press “Import 5 products”.', at: (p) => p.getByRole('button', { name: /^Import 5 products/ }), wait: 900 },
    { say: 'Done: 4 new items added, and the Masala Tea’s price updated. Nothing else on the menu changed.', at: (p) => p.getByText(/^Imported/).first(), act: 'show' },
    { say: 'Press “Menu” to go back to the list.', at: (p) => p.getByRole('button', { name: 'Menu', exact: true }).nth(1), wait: 900 },
    { say: 'The new items are on the menu, at their prices. Search for one to check it.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: 'Rolex', wait: 600 },
    { say: 'That’s it. Change a price in the list any time; use the spreadsheet for many items at once.', at: (p) => p.locator('table').first(), act: 'show' },
  ] }],
};
