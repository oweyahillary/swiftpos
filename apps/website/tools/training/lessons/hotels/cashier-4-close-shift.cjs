// Cashier 4: close your shift. Words follow the till's Help ("Close a shift"): "Shift open" in the top bar, count the
// drawer (the opening float included), each other method's total, Close shift, Done — sign out.
const { signIn } = require('../_common.cjs');
const panel = (p) => p.locator('.fixed');
module.exports = {
  id: 'cashier-4-close-shift', series: 'Cashier', n: 4, title: 'Close your shift', next: 'Add a customer to a sale',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'At the end of your shift, tap “Shift open” in the top bar.', at: (p) => p.getByText('Shift open', { exact: true }).first() },
      { say: 'Your shift so far: the orders, the sales by each way of paying, and the cash that should be in the drawer.', at: (p) => panel(p).getByText('Gross sales', { exact: true }).locator('../..'), act: 'show', wait: 800 },
      { say: 'Count all the cash in your drawer, the opening float included. Type it in “Counted cash in drawer”.', at: (p) => panel(p).getByText(/Counted cash in drawer/).locator('..').locator('input'), act: 'type', value: '14350' },
      { say: 'Type the card total from the card machine’s end-of-day slip.', at: (p) => panel(p).getByTestId('declare-card'), act: 'type', value: '4200' },
      { say: 'Type the M-Pesa total from the M-Pesa statement.', at: (p) => panel(p).getByTestId('declare-mpesa'), act: 'type', value: '18400' },
      { say: 'ZapTill checks your cash against what it expected. Green means it balances. If it is over or short, write a note to say why.', at: (p) => panel(p).getByText(/balances/), act: 'show' },
      { say: 'Press “Close shift & print Z-report”. Your Z-report slip prints.', at: (p) => panel(p).getByRole('button', { name: /^Close shift/ }) },
      { say: '“Shift closed”. Your count is saved for a manager to check.', at: (p) => panel(p).getByText('Shift closed', { exact: true }), act: 'show', wait: 1200 },
      { say: 'Press “Done — sign out”. The next person signs in and opens their own shift.', at: (p) => panel(p).getByRole('button', { name: 'Done — sign out' }) },
      { say: 'You are signed out: “Shift closed.” Well done, that is a full shift.', at: (p) => p.getByText('Shift closed.', { exact: true }), act: 'show', wait: 1200 },
    ],
  }],
};
