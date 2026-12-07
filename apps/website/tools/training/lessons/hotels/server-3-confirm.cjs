// Branch server 3: confirm a shift closed on another POS, from Close Branch on the server (ConfirmHere): details, the
// manager's own counts beside what the POS expects, Confirm shift (the POS records it).
const { seg } = require('../_server.cjs');
const box = (p) => p.getByTestId('confirm-form-sh-1');
module.exports = {
  id: 'server-3-confirm', series: 'Branch server', n: 3, title: 'Confirm a shift from another POS', next: 'Cash in or out on any drawer',
  segments: [seg({}, [
    { say: 'When a cashier closes a shift on any POS, you confirm it here on the server. Press “Close”.', at: (p) => p.getByRole('button', { name: 'Close', exact: true }).first(), wait: 800 },
    { say: '“Shifts to confirm”: Wanjiru’s shift on the Counter (T1) is waiting for a manager.', at: (p) => p.getByTestId('to-confirm'), act: 'show', wait: 1200 },
    { say: 'Tap the shift to open its details.', at: (p) => p.getByTestId('to-confirm').getByTestId('shift-sh-1') },
    { say: 'Its sales by payment method, and the cash the POS expects: the float plus cash sales.', at: (p) => p.getByTestId('details-sh-1'), act: 'show' },
    { say: 'Press “Confirm this shift”.', at: (p) => p.getByTestId('confirm-sh-1') },
    { say: 'Count the drawer yourself and type what YOU counted.', at: (p) => box(p).getByTestId('count-cash'), act: 'type', value: '14350' },
    { say: 'The M-Pesa total from the M-Pesa statement.', at: (p) => box(p).getByTestId('count-mpesa'), act: 'type', value: '18400' },
    { say: 'And the card total from the card machine.', at: (p) => box(p).getByTestId('count-card'), act: 'type', value: '4200' },
    { say: 'Each line says “balanced”, or how much is over or short. Where your count differs, write the reason.', at: (p) => box(p).locator('table'), act: 'show' },
    { say: 'Press “Confirm shift”. The Counter POS records it.', at: (p) => box(p).getByTestId('confirm-send-sh-1') },
    { say: 'Confirmed. The counts now show in the day’s totals, under “Confirmed”.', at: (p) => p.getByTestId('branch-totals'), act: 'show', wait: 1500 },
  ])],
};
