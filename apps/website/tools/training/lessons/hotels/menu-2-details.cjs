// Menu 2: edit an item's details. Tap the item: its name, category and description open on the right (ItemDetail);
// "Save details" saves them and says "Saved".
const { signIn } = require('../_common.cjs');
const detail = (p) => p.getByRole('button', { name: 'Save details' }).locator('..');
module.exports = {
  id: 'menu-2-details', series: 'Menu', n: 2, title: 'Edit an item’s details', next: 'Choices, upgrades and extras',
  segments: [{ scenario: { role: 'manager' }, setup: async (p) => { await signIn(p); await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.waitForTimeout(900); }, steps: [
    { say: 'On the Menu screen, tap an item’s name. Here, the Chicken Burger.', at: (p) => p.getByText('Chicken Burger', { exact: true }).first(), wait: 700 },
    { say: 'Its details open on the right: name, category and description.', at: (p) => detail(p), act: 'show' },
    { say: 'Fix the name here if it is spelt wrong. It is what the POS and the receipt show.', at: (p) => detail(p).locator('input').first(), act: 'show' },
    { say: 'The category decides where the item sits on the POS, and which kitchen printer gets it.', at: (p) => detail(p).locator('select').first(), act: 'show' },
    { say: 'Add a description for the kitchen. It prints on kitchen tickets, not on the customer’s receipt.', at: (p) => detail(p).locator('textarea'), act: 'type', value: 'Served with chips and kachumbari' },
    { say: 'Press “Save details”.', at: (p) => p.getByRole('button', { name: 'Save details' }), wait: 600 },
    { say: '“Saved”. The next kitchen ticket for a Chicken Burger shows the description.', at: (p) => p.getByText('Saved', { exact: true }).first(), act: 'show' },
  ] }],
};
