// Table service 3: notes and courses. "+ Note" on a line (NoteModal: quick picks, free text; only on a line not yet sent),
// "+ Note for the order"; a course per line (core/courses.ts: Starters, Mains, Desserts, Drinks; a line with a course is
// "Held" until fired, or "Fires now"); Send to kitchen sends what fires now; "🔥 Fire Mains" sends the held course.
const { signIn } = require('../_common.cjs');
const tile = (p, t) => p.getByRole('button').filter({ has: p.getByText(t, { exact: true }) }).first();
const line = (p, name) => p.getByTestId('cart-line').filter({ hasText: name });
const note = (p) => p.getByTestId('note-modal');
module.exports = {
  id: 'tables-3-notes-courses', series: 'Table service', n: 3, title: 'Notes and courses', next: 'Print the bill and split it',
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'Guests at T3. Tap the table.', at: (p) => tile(p, 'T3'), wait: 800 },
      { say: 'They order samosas to start…', at: (p) => p.getByText('Samosa (2)', { exact: true }).first() },
      { say: '…and a Nyama Choma 1kg to follow.', at: (p) => p.getByText('Nyama Choma 1kg', { exact: true }).first() },
      { say: 'The meat must be well done. Press “+ Note” under it.', at: (p) => line(p, 'Nyama Choma 1kg').getByTestId('line-note-btn') },
      { say: 'Tap a quick note, “Well done”, or type your own.', at: (p) => note(p).getByRole('button', { name: 'Well done' }) },
      { say: 'Press “Save note”. It prints on the kitchen ticket and the receipt. A note never changes the price.', at: (p) => note(p).getByRole('button', { name: 'Save note' }) },
      { say: 'The note shows under the item.', at: (p) => line(p, 'Nyama Choma 1kg').getByTestId('line-note'), act: 'show' },
      { say: 'For the whole order, press “+ Note for the order”.', at: (p) => p.getByTestId('order-note-btn') },
      { say: 'Type it: one guest has a nut allergy.', at: (p) => note(p).locator('textarea'), act: 'type', value: 'One guest has a nut allergy' },
      { say: 'Press “Save note”.', at: (p) => note(p).getByRole('button', { name: 'Save note' }) },
      { say: 'Now the courses. Choose “Starters” for the samosas.', at: (p) => line(p, 'Samosa (2)').getByLabel('Course'), act: 'show',
        then: (p) => line(p, 'Samosa (2)').getByLabel('Course').selectOption('Starters') },
      { say: 'A course waits (“Held”) until you send it. Starters should go now: tap “Held” to make it “Fires now”.', at: (p) => line(p, 'Samosa (2)').getByTestId('line-hold') },
      { say: 'Choose “Mains” for the Nyama Choma. It stays held.', at: (p) => line(p, 'Nyama Choma 1kg').getByLabel('Course'), act: 'show',
        then: (p) => line(p, 'Nyama Choma 1kg').getByLabel('Course').selectOption('Mains') },
      { say: 'Press “Send to kitchen”. Only the starters go, with the notes.', at: (p) => p.getByRole('button', { name: /Send to kitchen/ }) },
      { say: '“Sent 1 item to kitchen”. When the starters are eaten, press “Fire Mains”.', at: (p) => p.getByTestId('fire-courses').getByRole('button', { name: /Fire Mains/ }), wait: 700 },
      { say: 'The mains go to the kitchen now. Press “← Tables” to keep the table open.', at: (p) => p.getByRole('button', { name: '← Tables' }), act: 'show', wait: 700 },
    ],
  }],
};
