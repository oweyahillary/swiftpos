// Manager 17: set up an offer. Manager › Products › Offers (OffersScreen): offers apply by themselves at the POS and on the web
// on the days and hours set; "+ New offer": a name, the kind, the value, which items, when it runs; Switch off / Edit /
// Delete on each.
const { signIn, afternoon } = require('../_common.cjs');
const form = (p) => p.getByTestId('offer-form');
const fld = (p, label) => form(p).locator('label').filter({ has: p.getByText(label, { exact: true }) }).locator('input').first();
module.exports = {
  id: 'manager-17-offers', series: 'Manager', n: 17, title: 'Set up an offer', next: 'A tour of Settings',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Products” on the left.', at: (p) => p.getByRole('button', { name: 'Products', exact: true }).first(), wait: 800 },
      { say: 'Then the “Offers” tab.', at: (p) => p.getByRole('button', { name: 'Offers', exact: true }).first() },
      { say: 'Offers apply by themselves at the POS, on the days and hours you set. The cashier does nothing.', at: (p) => p.getByTestId('offer-row').first().locator('..'), act: 'show', wait: 1000 },
      { say: '“Weekend drinks”: 10% off the drinks on Saturday and Sunday.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Weekend drinks' }).first(), act: 'show' },
      { say: '“Bread + milk”: a loaf and a litre of milk together for KES 170.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Bread + milk' }).first(), act: 'show' },
      { say: 'To add one, press “+ New offer”.', at: (p) => p.getByTestId('offer-new') },
      { say: 'Give it a name. The cashier and the receipt show it.', at: (p) => fld(p, 'Name (the cashier and the receipt show it)'), act: 'type', value: 'Cooking oil deal' },
      { say: 'Choose the kind: “Amount off”.', at: (p) => form(p).getByRole('button', { name: 'Amount off', exact: true }) },
      { say: 'Type the amount off each one: KES 20.', at: (p) => fld(p, 'Amount off each item (KES)'), act: 'type', value: '20' },
      { say: 'Which items: press “Chosen items”.', at: (p) => form(p).getByRole('button', { name: 'Chosen items', exact: true }) },
      { say: 'Tick Cooking Oil 1L.', at: (p) => form(p).getByRole('checkbox', { name: 'Cooking Oil 1L' }) },
      { say: 'When it runs: leave the dates and times empty and it runs every day until you switch it off.', at: (p) => fld(p, 'From date').locator('xpath=ancestor::div[contains(@class, "border-t")][1]'), act: 'show' },
      { say: 'Press “Save offer”.', at: (p) => p.getByTestId('offer-save') },
      { say: 'The new offer is on the list. “Switch off” pauses one; “Edit” changes it.', at: (p) => p.getByTestId('offer-row').filter({ hasText: 'Cooking oil deal' }).first(), act: 'show', wait: 1000 },
    ],
  }],
};
