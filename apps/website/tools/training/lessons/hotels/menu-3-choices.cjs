// Menu 3: choices, upgrades and extras (with the online licence: the premium section under an item's details).
// ChoicesEditor: a CHOICE is a free preference (no price box); an UPGRADE is a priced ladder with one option at 0.
// Extras (add-ons) are shown under the item; they come in from the spreadsheet (Menu 4).
const { signIn } = require('../_common.cjs');
const prem = (p) => p.getByTestId('premium-choices');
const opt = (p, name) => prem(p).getByText(name, { exact: true }).locator('..').locator('input');
module.exports = {
  id: 'menu-3-choices', series: 'Menu', n: 3, title: 'Choices, upgrades and extras', next: 'Add items from a spreadsheet',
  segments: [{ scenario: { role: 'manager' }, setup: async (p) => { await signIn(p); await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.waitForTimeout(900); }, steps: [
    { say: 'With the online licence, each item also shows what it comes with, its choices and upgrades, and its extras.', at: (p) => p.getByText('Chicken Burger', { exact: true }).first(), wait: 800 },
    { say: 'A choice is free: the burger comes Normal or Spicy, and the price does not change.', at: (p) => prem(p).getByText('Spice', { exact: true }).locator('../..'), act: 'show' },
    { say: 'Now tap the Chips Masala.', at: (p) => p.getByText('Chips Masala', { exact: true }).first(), wait: 800 },
    { say: 'Its size is an upgrade: Regular is included at 0, and the customer pays more for Large.', at: (p) => prem(p).getByText('Size', { exact: true }).locator('../..'), act: 'show' },
    { say: 'To change what Large costs, type the new amount: KES 120.', at: (p) => opt(p, 'Large'), act: 'type', value: '120' },
    { say: 'Press Enter to save it. A Large Chips Masala now costs KES 120 more.', at: (p) => opt(p, 'Large'), act: 'show', then: (p) => p.keyboard.press('Enter'), wait: 700 },
    { say: 'Choice or Upgrade: these two buttons switch a group between free and priced.', at: (p) => prem(p).getByRole('button', { name: 'Choice', exact: true }).locator('..'), act: 'show' },
    { say: 'Now tap the Chicken Wings.', at: (p) => p.getByText('Chicken Wings', { exact: true }).first(), wait: 800 },
    { say: 'Extras are add-ons the customer can tick as many of as they like, each with its own price: here, dips.', at: (p) => prem(p).getByText('Dips', { exact: true }).locator('..'), act: 'show' },
    { say: 'Extras, choices and upgrades can all be set up from a spreadsheet. The next lesson shows how.', at: (p) => prem(p), act: 'show' },
  ] }],
};
