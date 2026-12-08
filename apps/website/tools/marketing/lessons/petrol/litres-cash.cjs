// Petrol 2: a fuel sale by litres, paid cash with the change worked out.
const { signIn, pay } = require('./_common.cjs');
module.exports = {
  id: 'litres-cash', title: 'Sell by litres, take cash', extra: 'petrol.js',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'Tap Pump 1.', at: (p) => p.getByText('Pump 1', { exact: true }), wait: 1000 },
      { say: 'Litres tab.', at: (p) => p.getByTestId('fuel-field-litres'), wait: 700 },
      { say: 'Type 20.', at: (p) => p.getByTestId('fuel-key-2'), then: async (p) => { await p.getByTestId('fuel-key-0').click(); } },
      { say: 'Amount worked out.', at: (p) => p.getByTestId('fuel-conversion'), act: 'show' },
      { say: 'Full tank option.', at: (p) => p.getByTestId('fuel-full-tank'), act: 'show' },
      { say: 'Add.', at: (p) => p.getByTestId('fuel-add') },
      { say: 'Charge.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), wait: 700 },
      { say: 'Cash chosen.', at: (p) => pay(p).locator('button').filter({ hasText: /Cash$/ }), act: 'show', wait: 700 },
      { say: 'Tendered 4,000.', at: (p) => pay(p).getByRole('button', { name: '4,000', exact: true }) },
      { say: 'Change.', at: (p) => pay(p).getByText('Change', { exact: true }).locator('..'), act: 'show' },
      { say: 'Charge.', at: (p) => pay(p).getByRole('button', { name: /Charge KES/ }) },
      { say: 'Payment successful.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }), act: 'show', wait: 1500 },
    ],
  }],
};
