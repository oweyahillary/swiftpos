// Manager 15: set up an offer. Manager › Menu › Offers (OffersScreen): offers apply by themselves at the POS and on the web
// on the days and hours set; "+ New offer": a name, the kind, the value, which items, when it runs; Switch off / Edit /
// Delete on each.
const { signIn, afternoon } = require('../_common.cjs');
const form = (p) => p.getByTestId('offer-form');
const fld = (p, label) => form(p).locator('label').filter({ has: p.getByText(label, { exact: true }) }).locator('input').first();
module.exports = {
  id: 'manager-15-offers', series: 'Manager', n: 15, title: 'Set up an offer', next: 'A tour of Settings',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Menu” on the left.', at: (p) => p.getByRole('button', { name: 'Menu', exact: true }).first(), wait: 800 },
      { say: 'Then the “Offers” tab.', at: (p) => p.getByRole('button', { name: 'Offers', exact: true }).first() },
      { say: 'Offers apply by themselves at the POS, on the days and hours you set. The cashier does nothing.', at: (p) => p.getByTestId('offer-row').first().locator('..'), act: 'show', wait: 1000 },
      { say: '“Happy Hour drinks”: 20% off the drinks, Monday to Friday, 17:00 to 19:00.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Happy Hour drinks' }).first(), act: 'show' },
      { say: '“Burger lunch deal”: a burger, chips and a soda for KES 950 at lunchtime.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Burger lunch deal' }).first(), act: 'show' },
      { say: 'To add one, press “+ New offer”.', at: (p) => p.getByTestId('offer-new') },
      { say: 'Give it a name. The cashier and the receipt show it.', at: (p) => fld(p, 'Name (the cashier and the receipt show it)'), act: 'type', value: 'Breakfast tea' },

      { say: 'Type the % off: 10.', at: (p) => fld(p, '% off'), act: 'type', value: '10' },
      { say: 'Which items: press “Chosen items”.', at: (p) => form(p).getByRole('button', { name: 'Chosen items', exact: true }) },
      { say: 'Tick Masala Tea.', at: (p) => form(p).getByRole('checkbox', { name: 'Masala Tea' }) },
      { say: 'When it runs: from 06:00…', at: (p) => fld(p, 'From time'), act: 'show', then: (p) => fld(p, 'From time').fill('06:00') },
      { say: '…to 10:00. With no days chosen, it runs every day.', at: (p) => fld(p, 'To time'), act: 'show', then: (p) => fld(p, 'To time').fill('10:00') },
      { say: 'Press “Save offer”.', at: (p) => p.getByTestId('offer-save') },
      { say: 'The new offer is on the list. “Switch off” pauses one; “Edit” changes it.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Breakfast tea' }).first(), act: 'show', wait: 1000 },
    ],
  }],
};
