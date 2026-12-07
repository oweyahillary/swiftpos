// Branch server 4: cash in / out on a drawer open on another POS, from the server (Drawers open now › Cash in / out);
// the POS that holds the drawer records it.
const { seg } = require('../_server.cjs');
const modal = (p) => p.getByTestId('shift-money-modal');
module.exports = {
  id: 'server-4-cash-out', series: 'Branch server', n: 4, title: 'Cash in or out on any drawer', next: 'Close the branch',
  segments: [seg({}, [
    { say: 'Money in or out of any drawer is recorded from the server too. Press “Close”.', at: (p) => p.getByRole('button', { name: 'Close', exact: true }).first(), wait: 800 },
    { say: '“Drawers open now”: every drawer open at the branch, on any POS, with the cash it should hold.', at: (p) => p.getByTestId('open-drawers'), act: 'show', wait: 1200 },
    { say: 'The Bar’s drawer is getting full, and KES 5,000 goes to the bank. Press “Cash in / out” on Otieno’s drawer.', at: (p) => p.getByTestId('drawer-float-sh-2') },
    { say: 'Choose “Cash out”.', at: (p) => p.getByTestId('shift-money-float_out') },
    { say: 'Type the amount: 5000.', at: (p) => modal(p).locator('input[type=number]'), act: 'type', value: '5000' },
    { say: 'Write the reason. It is required: here, “Banked”.', at: (p) => modal(p).getByPlaceholder('e.g. Banked'), act: 'type', value: 'Banked' },
    { say: 'Press “Save”.', at: (p) => p.getByTestId('shift-money-save') },
    { say: 'The Bar POS records it within about 15 seconds. Its expected cash goes down by KES 5,000.', at: (p) => p.getByTestId('drawer-sh-2'), act: 'show', wait: 1500 },
    { say: 'An expense paid from a drawer works the same way: press “Expense” instead.', at: (p) => p.getByTestId('drawer-expense-sh-2'), act: 'show' },
  ])],
};
