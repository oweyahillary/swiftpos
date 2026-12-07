// Manager 7: the Overview (ManagerPage Overview): today's sales for the whole branch, read from the cloud — the totals, the
// hours, open shifts, payments, top sellers, each POS, the shift report and each person's sales; another day by its date.
const { signIn, afternoon } = require('../_common.cjs');
const card = (p, title) => p.getByText(title, { exact: true }).first().locator('xpath=ancestor::div[contains(@class, "rounded-xl")][1]');
module.exports = {
  id: 'manager-7-overview', series: 'Manager', n: 7, title: 'The Overview', next: 'See the orders',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'The Overview is the first page a manager sees. It shows today for the whole branch: every POS, from the cloud.', at: (p) => p.getByTestId('overview-scope'), act: 'show', wait: 1000 },
      { say: 'Today’s sales, the number of orders, the average order and the VAT, each compared with yesterday.', at: (p) => p.getByTestId('overview-kpi').first().locator('..'), act: 'show' },
      { say: 'Sales hour by hour. Point at a bar to see that hour.', at: (p) => card(p, 'Hourly sales'), act: 'show' },
      { say: 'Who has a shift open, on which POS, and the float they started with.', at: (p) => p.getByTestId('overview-open-shifts'), act: 'show' },
      { say: 'How customers paid today.', at: (p) => p.getByTestId('overview-payment-mix'), act: 'show' },
      { say: 'What sold best today.', at: (p) => p.getByTestId('overview-top-sellers'), act: 'show' },
      { say: 'Your tables, and how many seats each has.', at: (p) => p.getByText('8 configured').locator('xpath=ancestor::div[contains(@class, "rounded-xl")][1]'), act: 'show' },
      { say: 'Each POS: its sales and orders today.', at: (p) => p.getByTestId('overview-by-till'), act: 'show' },
      { say: 'Today’s shifts: the sales, the cash each drawer should hold, and whether it is counted yet.', at: (p) => p.getByTestId('overview-shift-report'), act: 'show' },
      { say: 'Each person’s sales. Press “Payment methods” to see how their customers paid.', at: (p) => p.getByTestId('overview-staff-methods').first() },
      { say: 'Wanjiru’s sales by M-Pesa, cash and card.', at: (p) => p.getByTestId('overview-staff'), act: 'show', wait: 700 },
      { say: 'To look at another day, pick its date at the top.', at: (p) => p.getByTestId('overview-date-input'), act: 'show' },
    ],
  }],
};
