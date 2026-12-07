// Manager 10 (restaurant): see what sells. Manager › Sales › Item Mix: each dish and drink sold in the period, the number
// sold, the money it brought in and its share; by period; a CSV for your records.
const { signIn, afternoon } = require('../_common.cjs');
module.exports = {
  id: 'manager-10-item-mix', series: 'Manager', n: 10, title: 'See what sells', next: 'Read the monthly pack',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Item Mix” tab.', at: (p) => p.getByRole('button', { name: 'Item Mix', exact: true }).first() },
      { say: 'Every dish and drink sold today at this branch, best first.', at: (p) => p.getByText('Nyama Choma 1kg', { exact: true }).first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'Nyama Choma 1kg: 11 sold, KES 15,950. The most money today.', at: (p) => p.getByText('Nyama Choma 1kg', { exact: true }).first().locator('xpath=ancestor::tr[1]'), act: 'show' },
      { say: 'Chapati sold the most plates, 61, but brought in less.', at: (p) => p.getByText('Chapati', { exact: true }).first().locator('xpath=ancestor::tr[1]'), act: 'show' },
      { say: 'Choose a longer period, such as “This month”, to plan the menu and the buying.', at: (p) => p.getByRole('button', { name: 'This month', exact: true }).first().locator('..'), act: 'show' },
      { say: 'Press “CSV” to keep the list as a spreadsheet.', at: (p) => p.getByRole('button', { name: /CSV/ }).first(), act: 'show', wait: 900 },
    ],
  }],
};
