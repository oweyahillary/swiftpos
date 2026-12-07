// Manager 16 (shop): print barcode labels. Manager › Stock › Labels (LabelsTab): choose the items and how many labels of
// each, the label (size, what is on it, shared by the business) with a preview, the printer; "Print N labels".
const { signIn, afternoon } = require('../_common.cjs');
const tab = (p) => p.getByTestId('labels-tab');
module.exports = {
  id: 'manager-16-labels', series: 'Manager', n: 16, title: 'Print barcode labels', next: 'Set up an offer',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Stock” on the left.', at: (p) => p.getByRole('button', { name: 'Stock', exact: true }).first(), wait: 800 },
      { say: 'Then the “Labels” tab.', at: (p) => p.getByRole('button', { name: 'Labels', exact: true }).first() },
      { say: 'Every item, with its barcode. Find one by name or barcode here.', at: (p) => tab(p).getByPlaceholder('Search products by name or barcode'), act: 'type', value: 'milk', wait: 1000 },
      { say: 'Type how many labels you need: 24 for Fresh Milk 500ml.', at: (p) => tab(p).getByLabel('Labels of Fresh Milk 500ml'), act: 'show', then: (p) => tab(p).getByLabel('Labels of Fresh Milk 500ml').fill('24') },
      { say: 'Choose the label size your printer takes.', at: (p) => tab(p).getByLabel('Label size'), act: 'show' },
      { say: 'Choose what goes on it. The preview shows the label as it prints: name, price and barcode.', at: (p) => tab(p).locator('svg').first().locator('xpath=ancestor::div[contains(@class, "bg-white")][1]'), act: 'show' },
      { say: 'Choose the printer: a label printer, or the receipt printer.', at: (p) => tab(p).getByLabel('Print on'), act: 'show' },
      { say: 'Press “Print 24 labels”.', at: (p) => p.getByTestId('labels-print') },
      { say: 'The labels are sent to the printer. A label shows today’s price, so print new ones when a price changes.', at: (p) => p.getByTestId('labels-msg'), act: 'show', wait: 900 },
    ],
  }],
};
