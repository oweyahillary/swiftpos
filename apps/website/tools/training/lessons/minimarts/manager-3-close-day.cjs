// Manager 3: close the day. Words follow the till's Help ("Close the day"): Manager › Close › Close Day, "Cash you
// counted", "Count verified — close the day", "Day closed". The shifts are already confirmed (Manager 1).
const { signIn } = require('../_common.cjs');
module.exports = {
  id: 'manager-3-close-day', series: 'Manager', n: 3, title: 'Close the day', next: 'Read the shift report',
  segments: [{
    scenario: { role: 'manager', confirmed: true }, setup: signIn,
    steps: [
      { say: 'When the last shift is closed and confirmed, close the day. Press “Close” on the left.', at: (p) => p.getByRole('button', { name: 'Close', exact: true }).first(), wait: 800 },
      { say: '“Close Day” is open. It shows the drawers used today and what the cashiers counted.', at: (p) => p.getByText('Drawers on this day').locator('../..'), act: 'show', wait: 900 },
      { say: 'Count all the cash yourself. Type it in “Cash you counted”.', at: (p) => p.getByText('Cash you counted', { exact: true }).locator('..').locator('input'), act: 'type', value: '14350' },
      { say: 'Only after counting, press “Show expected cash” to compare.', at: (p) => p.getByText(/Show expected cash/).first() },
      { say: 'Your count matches what ZapTill expected: the variance is KES 0. If it is not, write why in “Notes”.', at: (p) => p.getByText(/variance/i).first(), act: 'show', wait: 700 },
      { say: 'Press “Count verified — close the day”.', at: (p) => p.getByRole('button', { name: /Count verified/ }) },
      { say: '“Day closed”. The day’s count is saved. A shift opened later today starts a new count.', at: (p) => p.getByText('Day closed', { exact: true }).locator('..'), act: 'show', wait: 1200 },
    ],
  }],
};
