// Petrol 1: a fuel sale by amount, the forecourt shop items scanned onto the same sale, paid by M-Pesa.
// Kifaru Fuel & Mart (../../../till-shots/petrol.js): Pump 3 is diesel; Engine Oil 1L and Water 1L by their barcodes.
const { signIn, scan, pay } = require('./_common.cjs');
module.exports = {
  id: 'pump-sale', title: 'A fuel sale with shop items', extra: 'petrol.js',
  segments: [{
    scenario: { shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'The forecourt: every pump with its grade and price.', wait: 1200 },
      { say: 'A gauge for each grade.', at: (p) => p.getByTestId('fuel-gauges'), act: 'show' },
      { say: 'Tap the pump.', at: (p) => p.getByText('Pump 3', { exact: true }) },
      { say: 'The fuel keypad.', at: (p) => p.getByTestId('fuel-keypad'), act: 'show', wait: 700 },
      { say: 'Quick amount 2,000.', at: (p) => p.getByTestId('fuel-quick').filter({ hasText: /2,000/ }) },
      { say: 'The litres worked out.', at: (p) => p.getByTestId('fuel-conversion'), act: 'show' },
      { say: 'Add to sale.', at: (p) => p.getByTestId('fuel-add') },
      { say: 'Diesel on the sale.', at: (p) => p.getByText('Diesel', { exact: true }).last(), act: 'show', wait: 700 },
      { say: 'The shop tab.', at: (p) => p.getByTestId('forecourt-tab-shop') },
      { say: 'Scan engine oil.', at: (p) => p.getByText('Current order', { exact: true }), act: 'show', then: scan('6161200000004'), wait: 800 },
      { say: 'Scan water.', at: (p) => p.getByText('Engine Oil 1L', { exact: true }).last(), act: 'show', then: scan('6161200000007'), wait: 800 },
      { say: 'Fuel and shop on one sale.', at: (p) => p.getByText('Total', { exact: true }).last(), act: 'show' },
      { say: 'Charge.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last() },
      { say: 'M-Pesa.', at: (p) => pay(p).locator('button').filter({ hasText: /M-?Pesa$/ }), wait: 700 },
      { say: 'Reference.', at: (p) => pay(p).getByPlaceholder('QHX4K2L9MP'), act: 'type', value: 'SKF8D2R4LM' },
      { say: 'Charge.', at: (p) => pay(p).getByRole('button', { name: /Charge KES/ }) },
      { say: 'Payment successful.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }), act: 'show', wait: 1500 },
      { say: 'New order.', at: (p) => p.getByRole('button', { name: 'New order', exact: true }) },
      { say: 'Back on the pumps, the sale counted.', wait: 1200 },
    ],
  }],
};
