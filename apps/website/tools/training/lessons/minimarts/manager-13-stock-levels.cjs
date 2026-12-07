// Manager 13 (shop): check stock levels. Manager › Stock › Stock: every stock-tracked item, its quantity on hand and its
// low-stock line, lowest first; Critical / Low / OK; "Low stock" filters to what needs ordering. The page only reads.
const { signIn, afternoon } = require('../_common.cjs');
const row = (p, name) => p.getByText(name, { exact: true }).first().locator('xpath=ancestor::tr[1]');
module.exports = {
  id: 'manager-13-stock-levels', series: 'Manager', n: 13, title: 'Check stock levels', next: 'Record wastage',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Stock” on the left.', at: (p) => p.getByRole('button', { name: 'Stock', exact: true }).first(), wait: 800 },
      { say: 'Every item you keep stock of: how many are on hand, and the level at which it counts as low. The lowest are at the top.', at: (p) => p.getByText('Threshold', { exact: true }).first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'Cooking Oil 1L: only 3 left, below its line of 6. That is “Critical”.', at: (p) => row(p, 'Cooking Oil 1L'), act: 'show' },
      { say: 'White Bread 400g: 9 left, just under 10. That is “Low”.', at: (p) => row(p, 'White Bread 400g'), act: 'show' },
      { say: 'To see only what needs ordering, press “Low stock”.', at: (p) => p.getByRole('button', { name: /^Low stock/ }).first() },
      { say: 'Three items to order. Each sale lowers the count, and stock received raises it.', at: (p) => p.getByText('Threshold', { exact: true }).first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 800 },
    ],
  }],
};
