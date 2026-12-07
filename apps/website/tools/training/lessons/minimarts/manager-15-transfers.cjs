// Manager 15 (shop): receive a transfer. Manager › Stock › Transfers (TransfersTab): stock on its way from another branch;
// Receive, count what arrived (less than sent is recorded as short, with a note), "Receive into this branch" — the stock is
// in this branch at once (Stock levels). "+ New transfer" sends stock the other way.
const { signIn, afternoon } = require('../_common.cjs');
const form = (p) => p.locator('[data-testid^="transfer-receive-form-"]').first();
const count = (p, name) => form(p).getByText(name).first().locator('xpath=ancestor::div[1]').locator('input');
module.exports = {
  id: 'manager-15-transfers', series: 'Manager', n: 15, title: 'Receive a transfer', next: 'Print barcode labels',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'Press “Stock” on the left.', at: (p) => p.getByRole('button', { name: 'Stock', exact: true }).first(), wait: 800 },
      { say: 'Then the “Transfers” tab.', at: (p) => p.getByRole('button', { name: 'Transfers', exact: true }).first() },
      { say: 'TR-0039 is on its way from the Thika Road branch: 12 Cooking Oil and 24 Fresh Milk.', at: (p) => p.getByText('TR-0039', { exact: true }).locator('xpath=ancestor::div[contains(@class, "rounded")][1]'), act: 'show', wait: 1000 },
      { say: 'When the delivery arrives, press “Receive”.', at: (p) => p.getByRole('button', { name: 'Receive', exact: true }).first() },
      { say: 'Count what came. All 12 Cooking Oil are here.', at: (p) => count(p, 'Cooking Oil 1L'), act: 'show' },
      { say: 'Only 22 Fresh Milk arrived. Type 22.', at: (p) => count(p, 'Fresh Milk 500ml'), act: 'type', value: '22' },
      { say: 'Something is short, so say what happened.', at: (p) => form(p).getByPlaceholder(/^Note/), act: 'type', value: '2 packs burst on the way' },
      { say: 'Press “Receive into this branch”.', at: (p) => form(p).getByRole('button', { name: 'Receive into this branch' }) },
      { say: 'Received. The stock is in this branch now, and the shortfall is on record.', at: (p) => p.getByTestId('transfer-msg'), act: 'show', wait: 1000 },
      { say: 'Check it on the “Stock” tab.', at: (p) => p.getByRole('button', { name: 'Stock', exact: true }).last() },
      { say: 'Cooking Oil 1L is up from 3 to 15.', at: (p) => p.getByText('Cooking Oil 1L', { exact: true }).first().locator('xpath=ancestor::tr[1]'), act: 'show', wait: 1000 },
      { say: 'To send stock to another branch, use “+ New transfer” on the Transfers tab.', at: (p) => p.getByRole('button', { name: 'Transfers', exact: true }).first(), act: 'show' },
    ],
  }],
};
