// Manager 1: confirm a cashier's shift. Words follow the till's Help ("Confirm a shift"): Manager PIN, find the shift that
// says "Awaiting manager" (Overview › Shift report — today), Confirm, type what YOU counted, a reason for any difference,
// Confirm shift. The manager's cash count is KES 50 under the cashier's here, to show the reason box.
const { signIn } = require('../_common.cjs');
const box = (p) => p.getByTestId('confirm-shift');
module.exports = {
  id: 'manager-1-confirm-shift', series: 'Manager', n: 1, title: 'Confirm a cashier’s shift', next: 'Void or refund a sale',
  segments: [{
    scenario: { role: 'manager', awaiting: true }, setup: signIn,
    steps: [
      { say: 'Sign in with your manager PIN. ZapTill opens on the Overview: today’s sales at a glance.', at: (p) => p.getByText('Overview', { exact: true }).last(), act: 'show', wait: 800 },
      { say: 'Scroll down to “Shift report — today”. A closed shift says “Awaiting manager” until you check it.', at: (p) => p.getByText(/Awaiting manager/).first(), act: 'show' },
      { say: 'Press “Confirm” under it.', at: (p) => p.getByRole('button', { name: 'Confirm', exact: true }).first() },
      { say: 'Count every payment yourself. The cashier’s figure is beside each box.', at: (p) => box(p).getByTestId('confirm-table'), act: 'show', wait: 900 },
      { say: 'Count the cash in the drawer and type what YOU counted. Here, KES 14,300.', at: (p) => box(p).getByTestId('confirm-cash'), act: 'type', value: '14300' },
      { say: 'Your count is KES 50 less than the cashier’s. Write the reason.', at: (p) => box(p).getByTestId('reason-cash'), act: 'type', value: 'KES 50 short, cashier told' },
      { say: 'Check the M-Pesa total against the M-Pesa statement, and type it.', at: (p) => box(p).getByTestId('confirm-mpesa'), act: 'type', value: '18400' },
      { say: 'And the card total from the card machine’s slip.', at: (p) => box(p).getByTestId('confirm-card'), act: 'type', value: '4200' },
      { say: 'Press “Confirm shift”.', at: (p) => box(p).getByRole('button', { name: /Confirm shift/ }) },
      { say: '“Shift confirmed”. The cash difference and your reason are saved with the shift.', at: (p) => p.getByText('Shift confirmed', { exact: true }).locator('../..'), act: 'show', wait: 1200 },
      { say: 'Press “Done”.', at: (p) => p.getByRole('button', { name: 'Done', exact: true }) },
      { say: 'The shift now says “Confirmed”. Do the same for every shift before you close the day.', at: (p) => p.getByText(/^Confirmed/).first(), act: 'show', wait: 1200 },
    ],
  }],
};
