// Manager 14: record wastage. Manager › Stock › Wastage (TillWastage): find the item, how many, why; saved on this POS at
// once and sent to the cloud (online: recorded with its reference at once).
const { signIn, afternoon } = require('../_common.cjs');
const box = (p) => p.getByTestId('till-wastage');
module.exports = {
  id: 'manager-14-wastage', series: 'Manager', n: 14, title: 'Record wastage', next: 'Set up an offer',
  segments: [{
    scenario: { role: 'manager', shiftOpen: true }, at: afternoon, setup: signIn,
    steps: [
      { say: 'When something is thrown away, write it off. Press “Stock” on the left.', at: (p) => p.getByRole('button', { name: 'Stock', exact: true }).first(), wait: 800 },
      { say: 'Then the “Wastage” tab.', at: (p) => p.getByRole('button', { name: 'Wastage', exact: true }).first() },
      { say: 'Type a few letters of the item.', at: (p) => p.getByTestId('till-wastage-search'), act: 'type', value: 'tilap' },
      { say: 'Tap it: Tilapia Whole.', at: (p) => box(p).getByRole('button').filter({ hasText: 'Tilapia Whole' }).first() },
      { say: 'Type how many.', at: (p) => box(p).getByLabel('Quantity of Tilapia Whole'), act: 'type', value: '1' },
      { say: 'Choose why: “Spoiled / gone off”.', at: (p) => p.getByTestId('till-wastage-reason'), act: 'show', then: (p) => p.getByTestId('till-wastage-reason').selectOption({ label: 'Spoiled / gone off' }) },
      { say: 'Add a note if it helps.', at: (p) => box(p).getByPlaceholder('Note (optional)'), act: 'type', value: 'Fridge left open overnight' },
      { say: 'Press “Record wastage”.', at: (p) => p.getByTestId('till-wastage-save') },
      { say: 'It is recorded, with its reference, and goes to the cloud.', at: (p) => box(p).getByText(/^Recorded as/), act: 'show', wait: 900 },
    ],
  }],
};
