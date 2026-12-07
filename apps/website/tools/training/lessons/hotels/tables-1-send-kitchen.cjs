// Table service 1: seat a table and send the order to the kitchen. Dine in opens on the table map (TablesView: an amber
// table has an open order); tap a free table, the guests (Pax), items with a choice (VariantModal: the burger's Spice) and
// extras (the wings' Dips, KES 50 each), Send to kitchen (only what is not sent yet; 🍳 on a sent line), Hold order — the
// table stays open (amber, its items, total and time).
const { signIn } = require('../_common.cjs');
const modal = (p) => p.locator('.fixed').filter({ hasText: 'Customise your order' }).last();
const tile = (p, t) => p.getByRole('button').filter({ has: p.getByText(t, { exact: true }) }).first();
module.exports = {
  id: 'tables-1-send-kitchen', series: 'Table service', n: 1, title: 'Seat a table and send to the kitchen', next: 'Hold an order and open it again',
  segments: [{
    scenario: { shiftOpen: true, tabs: true }, setup: signIn,
    steps: [
      { say: 'For guests eating in, the POS opens on the table map. An amber table already has an open order.', at: (p) => tile(p, 'T2'), act: 'show', wait: 800 },
      { say: 'Seat your guests, then tap their table. Here, T4.', at: (p) => tile(p, 'T4') },
      { say: 'The order is now for table T4.', at: (p) => p.getByText('T: T4', { exact: true }), act: 'show' },
      { say: 'Type how many guests are at the table under “Pax”: 2.', at: (p) => p.getByPlaceholder('Pax'), act: 'type', value: '2' },
      { say: 'Tap each dish they order. A Chicken Burger first.', at: (p) => p.getByText('Chicken Burger', { exact: true }).first() },
      { say: 'The burger asks how it should be made. Tap “Spicy”.', at: (p) => modal(p).getByRole('button', { name: /Spicy/ }) },
      { say: 'Press “Add to order”.', at: (p) => modal(p).getByRole('button', { name: 'Add to order' }) },
      { say: 'Next, Chicken Wings.', at: (p) => p.getByText('Chicken Wings', { exact: true }).first() },
      { say: 'Wings come with dips, KES 50 each. The guest wants garlic: tap “Garlic”.', at: (p) => modal(p).getByRole('button', { name: /Garlic/ }) },
      { say: 'The item total now includes the dip: KES 700. Press “Add to order”.', at: (p) => modal(p).getByRole('button', { name: 'Add to order' }) },
      { say: 'And a Passion Juice.', at: (p) => p.getByText('Passion Juice', { exact: true }).first() },
      { say: 'Each dish shows its choices and extras on the order.', at: (p) => p.getByTestId('cart-line').nth(1), act: 'show' },
      { say: 'Press “Send to kitchen”. The kitchen ticket prints with the table number.', at: (p) => p.getByRole('button', { name: /Send to kitchen/ }) },
      { say: '“Sent 3 items to kitchen”. A sent item shows the 🍳 mark, so nobody sends it twice.', at: (p) => p.getByText(/^Sent 3 items to kitchen/), act: 'show', wait: 800 },
      { say: 'Press “Hold order”. The table stays open while the guests eat.', at: (p) => p.getByRole('button', { name: /Hold order/ }) },
      { say: 'T4 is amber now: its items, its total and how long it has been open. Tap it any time to add more.', at: (p) => tile(p, 'T4'), act: 'show', wait: 900 },
    ],
  }],
};
