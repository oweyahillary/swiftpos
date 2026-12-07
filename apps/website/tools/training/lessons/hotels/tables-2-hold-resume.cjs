// Table service 2: hold an order and open it again. A table's order is kept on the table (TablesView): tap it, add a
// round, Send to kitchen (only the new item), "← Tables" holds it again (handleBackToTables → autoHold). A takeaway is
// held with "Hold order" and comes back from "held" in the top bar (HeldOrdersModal: label, number, items, time, Recall).
const { signIn } = require('../_common.cjs');
const tile = (p, t) => p.getByRole('button').filter({ has: p.getByText(t, { exact: true }) }).first();
const heldBox = (p) => p.locator('.fixed').filter({ hasText: 'Held orders' }).last();
module.exports = {
  id: 'tables-2-hold-resume', series: 'Table service', n: 2, title: 'Hold an order and open it again', next: 'Notes and courses',
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'Table T2 is eating. Their order stays on the table until they pay. Tap T2 to open it.', at: (p) => tile(p, 'T2'), wait: 800 },
      { say: 'Their order is back on the right, as it was. The 🍳 mark shows what the kitchen already has.', at: (p) => p.getByTestId('cart-line').first(), act: 'show' },
      { say: 'They order another round of sodas. Tap “Soda 500ml”.', at: (p) => p.getByText('Soda 500ml', { exact: true }).first() },
      { say: 'Press “Send to kitchen”. Only the new item goes; the kitchen does not get the rest again.', at: (p) => p.getByRole('button', { name: /Send to kitchen/ }) },
      { say: '“Sent 1 item to kitchen”. Press “← Tables”. The order is held on T2 again.', at: (p) => p.getByRole('button', { name: '← Tables' }), wait: 700 },
      { say: 'T2 now shows 6 items, KES 1,950.', at: (p) => tile(p, 'T2'), act: 'show' },
      { say: 'A takeaway can be held too. Press “Takeaway”.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first() },
      { say: 'A customer orders two samosas…', at: (p) => p.getByText('Samosa (2)', { exact: true }).first() },
      { say: '…and a Masala Tea.', at: (p) => p.getByText('Masala Tea', { exact: true }).first() },
      { say: 'They step aside to take a call. Press “Hold order” and serve the next customer.', at: (p) => p.getByRole('button', { name: /Hold order/ }) },
      { say: 'The top bar counts the held orders. When the customer is back, tap “held”.', at: (p) => p.getByTitle('Held orders'), wait: 700 },
      { say: 'Every held order: its name, number, items, how long it has waited and its total.', at: (p) => heldBox(p).locator('.space-y-2').first(), act: 'show', wait: 700 },
      { say: 'Press “Recall” on the takeaway.', at: (p) => heldBox(p).locator('div.rounded-xl').filter({ hasText: /^Takeaway/ }).getByRole('button', { name: 'Recall' }) },
      { say: 'The order is back. Add to it, or press “Charge” to take payment.', at: (p) => p.getByRole('button', { name: /Charge KES/ }).last(), act: 'show', wait: 700 },
    ],
  }],
};
