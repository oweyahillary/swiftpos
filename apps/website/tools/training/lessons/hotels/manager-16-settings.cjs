// Manager 16: a tour of Settings. Manager › Settings: General (business-wide rules: 24-hour operation, the void window,
// refunds while offline), Printing, and Staff (add a person, change a PIN, deactivate — never delete).
const { signIn, afternoon } = require('../_common.cjs');
const card = (p, title) => p.getByText(title, { exact: true }).first().locator('xpath=ancestor::div[contains(@class, "rounded-xl")][1]');
module.exports = {
  id: 'manager-16-settings', series: 'Manager', n: 16, title: 'A tour of Settings', next: null,
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Settings” on the left.', at: (p) => p.getByRole('button', { name: 'Settings', exact: true }).first(), wait: 800 },
      { say: '“General” holds the rules for every POS in the business.', at: (p) => p.getByRole('button', { name: 'General', exact: true }).first(), act: 'show', wait: 1000 },
      { say: '24-hour operation: for a business that stays open past midnight. Off, the POS locks when the date changes, until the day is closed.', at: (p) => card(p, '24-hour operation'), act: 'show' },
      { say: 'The void window: how long after a sale a manager may still void it. After that, it is a refund.', at: (p) => card(p, 'Void window'), act: 'show' },
      { say: 'Which payments can be refunded while the POS is offline.', at: (p) => card(p, 'Refunds while the POS is offline'), act: 'show' },
      { say: 'The “Printing” tab: where each category prints.', at: (p) => p.getByRole('button', { name: 'Printing', exact: true }).first() },
      { say: 'Kitchen gets the cooked food, Packing gets every order, and the customer’s receipt prints at the POS.', at: (p) => p.getByText('Kitchen', { exact: true }).first().locator('xpath=ancestor::div[contains(@class, "space-y-2")][1]'), act: 'show', wait: 1000 },
      { say: 'The “Staff” tab: everyone who signs in.', at: (p) => p.getByRole('button', { name: 'Staff', exact: true }).first(), wait: 900 },
      { say: 'Each person, their role, and buttons to rename them, change their PIN, or stop their PIN working.', at: (p) => p.getByText('Wanjiru', { exact: true }).first().locator('xpath=ancestor::div[contains(@class, \"items-center\")][1]'), act: 'show', wait: 900 },
      { say: 'To add someone, press “Add staff member”: their name, a PIN and a role. Staff are never deleted, so old sales keep the cashier’s name.', at: (p) => p.getByRole('button', { name: 'Add staff member', exact: true }), act: 'show' },
    ],
  }],
};
