// Petrol 3: the attendant closes the shift (the same close as every POS).
const { signIn } = require('./_common.cjs');
const panel = (p) => p.locator('.fixed');
module.exports = {
  id: 'close-shift', title: 'Close the shift', extra: 'petrol.js',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'Shift open.', at: (p) => p.getByText('Shift open', { exact: true }).first(), wait: 1000 },
      { say: 'Summary.', at: (p) => panel(p).getByText('Gross sales', { exact: true }).locator('../..'), act: 'show', wait: 800 },
      { say: 'Counted cash.', at: (p) => panel(p).getByText(/Counted cash in drawer/).locator('..').locator('input'), act: 'type', value: '14350' },
      { say: 'Card.', at: (p) => panel(p).getByTestId('declare-card'), act: 'type', value: '4200' },
      { say: 'M-Pesa.', at: (p) => panel(p).getByTestId('declare-mpesa'), act: 'type', value: '18400' },
      { say: 'Balances.', at: (p) => panel(p).getByText(/balances/), act: 'show' },
      { say: 'Close shift.', at: (p) => panel(p).getByRole('button', { name: /^Close shift/ }) },
      { say: 'Shift closed.', at: (p) => panel(p).getByText('Shift closed', { exact: true }), act: 'show', wait: 1200 },
    ],
  }],
};
