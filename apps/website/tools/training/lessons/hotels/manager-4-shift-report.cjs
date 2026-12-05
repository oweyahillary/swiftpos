// Manager 4: read the shift report. Manager › Sales › Shift report: the live report for the shifts running now, or a
// chosen shift; the slip shows sales by each way of paying, then the cash the drawer should hold; Print report.
const { signIn } = require('../_common.cjs');
const slip = (p) => p.getByText('SALES BY METHOD').locator('xpath=ancestor::*[contains(., "SHIFT REPORT")][1]');
module.exports = {
  id: 'manager-4-shift-report', series: 'Manager', n: 4, title: 'Read the shift report', next: null,
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, setup: signIn,
    steps: [
      { say: 'To see how a shift is going, press “Sales” on the left.', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 800 },
      { say: 'Then the “Shift report” tab.', at: (p) => p.getByRole('button', { name: /Shift report/ }).first() },
      { say: 'This is the live report for every shift running now. Choose an earlier shift here.', at: (p) => p.locator('select').first(), act: 'show', wait: 1000 },
      { say: 'The top shows the cashier, when the shift opened, and whether it is still open.', at: (p) => slip(p), act: 'show', part: [0.16, 0.35] },
      { say: '“Sales by method”: how much came in as cash, M-Pesa and card, and how many sales of each.', at: (p) => slip(p), act: 'show', part: [0.36, 0.51] },
      { say: '“Cash reconciliation”: the opening float plus cash sales, less cash out and expenses, gives the cash expected in the drawer.', at: (p) => slip(p), act: 'show', part: [0.67, 0.94] },
      { say: 'Press “Print report” for a paper copy. That is the end of the manager lessons.', at: (p) => p.getByRole('button', { name: 'Print report' }), act: 'show' },
    ],
  }],
};
