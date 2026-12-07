// Manager 12: record an expense. Manager › Expenses: today's money paid out; "+ Record expense" (RecordExpenseForm): type,
// description, amount and how it was paid. Cash with a shift open comes out of this POS's drawer, so the shift's expected
// cash goes down; it is saved with the manager's name and syncs to the cloud.
const { signIn, afternoon } = require('../_common.cjs');
const form = (p) => p.getByTestId('record-expense-form');
const field = (p, label) => form(p).getByText(label, { exact: true }).locator('..').locator('input, select').first();
module.exports = {
  id: 'manager-12-expense', series: 'Manager', n: 12, title: 'Record an expense', next: 'Check stock levels',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Expenses” on the left.', at: (p) => p.getByRole('button', { name: 'Expenses', exact: true }).first(), wait: 800 },
      { say: 'Today’s money paid out: what, how it was paid and by whom.', at: (p) => p.getByText('Description', { exact: true }).first().locator('xpath=ancestor::table[1]'), act: 'show', wait: 1000 },
      { say: 'To add one, press “+ Record expense”.', at: (p) => p.getByTestId('record-expense') },
      { say: 'Choose the type: “Supplies”.', at: (p) => field(p, 'Type'), act: 'show', then: (p) => field(p, 'Type').selectOption({ label: 'Supplies' }) },
      { say: 'Say what it was for.', at: (p) => field(p, 'Description'), act: 'type', value: 'Cleaning supplies' },
      { say: 'Type the amount: KES 1,500.', at: (p) => field(p, 'Amount (KES)'), act: 'type', value: '1500' },
      { say: 'How it was paid. Here, cash.', at: (p) => field(p, 'Paid with'), act: 'show' },
      { say: 'Cash comes out of this POS’s drawer, so the shift’s expected cash goes down by the same amount.', at: (p) => p.getByTestId('record-expense-drawer'), act: 'show' },
      { say: 'Press “Save expense”.', at: (p) => p.getByTestId('record-expense-save') },
      { say: 'It is saved with your name as the one who approved it.', at: (p) => p.getByTestId('record-expense-saved'), act: 'show', wait: 900 },
      { say: 'And it is on today’s list.', at: (p) => p.getByText('Cleaning supplies', { exact: true }).first().locator('xpath=ancestor::tr[1]'), act: 'show' },
    ],
  }],
};
