// The web POS lessons (series "Web POS"), one definition per lesson for both business types: hotels (Mama Lishe Grill,
// Ngong Road) and minimarts (Kijani Basket, Kahawa West). lessons/web/<biz>/<id>.cjs is require('../_pos-lessons.cjs')(biz, id).
// The owner sells on the web POS (no PIN: "Open POS" in the sidebar). Every lesson but the first starts with the owner's
// own shift already open on the branch's web POS since 08:00 (KES 2,000 float, seven sales: web-shots api/pos.cjs,
// scenario posShift) and the branch chosen in the sidebar (scenario branch), so "Open POS" opens straight on the POS.
// Items with an offer that runs on some days (catalogue: Wings Wednesday, Chapati 2 + 1, Weekend milk, Soda 3 + 1, the
// weekend and big-spend offers) are left out, so every figure here is the same on any day.
const { openPos, box, button, B, toPos, fullWidthShop, darkPos } = require('./_pos.cjs');

const SERIES = 'Web POS';
const TITLES = {
  'pos-1-open-shift': 'Open the POS and start a shift',
  'pos-2-dine-in': 'Sell to a table (dine in)',
  'pos-2-scan-sale': 'Scan and sell, take cash',
  'pos-3-takeaway': 'Takeaway with a choice and a note',
  'pos-3-weighed': 'Sell items by weight',
  'pos-4-kitchen': 'Send to the kitchen, charge later',
  'pos-4-hold': 'Hold a sale and come back to it',
  'pos-5-mpesa': 'Take M-Pesa with a prompt',
  'pos-6-split': 'Split a payment: cash and M-Pesa',
  'pos-7-customer-discount': 'Add the customer and a discount',
  'pos-8-history': 'Find a sale in the order history',
  'pos-9-cash-out': 'Take cash out of the drawer',
  'pos-10-expense': 'Pay an expense from the drawer',
  'pos-11-close-shift': 'Close your shift',
  'pos-12-confirm-z': 'Confirm the shift and print the Z report',
};
const ORDER = {
  hotels: ['pos-1-open-shift', 'pos-2-dine-in', 'pos-3-takeaway', 'pos-4-kitchen', 'pos-5-mpesa', 'pos-6-split', 'pos-7-customer-discount',
    'pos-8-history', 'pos-9-cash-out', 'pos-10-expense', 'pos-11-close-shift', 'pos-12-confirm-z'],
  minimarts: ['pos-1-open-shift', 'pos-2-scan-sale', 'pos-3-weighed', 'pos-4-hold', 'pos-5-mpesa', 'pos-6-split', 'pos-7-customer-discount',
    'pos-8-history', 'pos-9-cash-out', 'pos-10-expense', 'pos-11-close-shift', 'pos-12-confirm-z'],
};

// ── Small pieces ──────────────────────────────────────────────────────────────────────────────────────────────────────
const item = (p, name) => p.getByText(name, { exact: true }).first();
const table = (p, name) => p.getByRole('button', { name: new RegExp('^' + name + '\\b') }).first();
const charge = (p) => p.getByRole('button', { name: /^Charge\s+KES/ }).last();
const scanBox = (p) => p.getByPlaceholder('Scan barcode or enter PLU…');
// The code goes in with "Look up", not Enter: typed this fast, Enter would be taken as a scanner's AND as the box's own
// submit, and the item added twice (MinimartPOS.tsx: the window keydown scanner buffer and the scan form both fire).
const enter = async (p) => { await p.getByRole('button', { name: 'Look up', exact: true }).click(); await p.waitForTimeout(500); };
// The scan box clears itself 2 s after an item is found (MinimartPOS processScan), so the next code waits for that.
const scan = (say, code) => ({ say, at: (p) => scanBox(p), act: 'type', value: code, then: enter, wait: 2300 });
const opened = { as: 'owner', posShift: 'open', branch: 'br-1' };
const openStep = (biz) => ({ say: biz === 'hotels'
  ? 'Ngong Road is the branch chosen in the sidebar. Click “Open POS”: your shift is already open, so the POS opens ready to sell.'
  : 'Kahawa West is the branch chosen in the sidebar. Click “Open POS”: your shift is already open, so the POS opens ready to sell.',
  at: (p) => openPos(p), wait: 600 });
const success = (say) => ({ say, at: (p) => p.getByText('Payment successful', { exact: true }).locator('xpath=ancestor::div[.//button[normalize-space()="New order"]][1]'), act: 'show', wait: 1500 });
const shop = (biz) => (biz === 'minimarts' ? fullWidthShop : null);

// ── The lessons ───────────────────────────────────────────────────────────────────────────────────────────────────────
const L = {};

L['pos-1-open-shift'] = (biz) => {
  const h = biz === 'hotels';
  const t = B[biz];
  return [{ scenario: { as: 'owner' }, setup: shop(biz), steps: [
    ...toPos(biz, 'The web POS sells from any computer or tablet with a web browser. In the sidebar, click “Open POS”.'),
    { say: 'Before you sell, you open a shift: the money in your cash drawer from now until you close it.', at: (p) => box(p), act: 'show', wait: 1200 },
    { say: h ? 'Wanjiru and Otieno already have shifts running on the Counter and Bar POS. You can join one, or start your own shift on the web POS.'
      : 'Kevin and Mercy already have shifts running on Counter 1 and Counter 2. You can join one, or start your own shift on the web POS.',
      at: (p) => p.getByTestId('join-or-own'), act: 'show' },
    { say: `Under “Which POS are you selling on?”, choose “${t.till} · your own shift”.`, at: (p) => box(p).locator('select').first(), act: 'show',
      then: async (p) => { const sel = box(p).locator('select').first(); const label = (await sel.locator('option').allTextContents()).find((x) => x.includes('your own shift')); await sel.selectOption({ label }); } },
    { say: 'Count the cash in your drawer and type it as the opening float. Here, KES 2,000.', at: (p) => p.getByPlaceholder('e.g. 5000'), act: 'type', value: '2000' },
    { say: 'Click “Open Shift”.', at: (p) => button(p, 'Open Shift') },
    h ? { say: 'Your shift is open. A restaurant’s POS starts on the tables; a green dot means the table is free.', at: (p) => table(p, 'T1').locator('..'), act: 'show', wait: 1200 }
      : { say: 'Your shift is open. The shop’s POS starts on the scan box: scan a barcode or type a PLU code to sell.', at: (p) => scanBox(p), act: 'show', wait: 1200 },
    { say: 'When you finish, “End Shift” closes the shift. Next to it, “Float” and “Expense” record cash in or out and expenses.', at: (p) => p.getByRole('button', { name: /End Shift/ }).first(), act: 'show' },
  ] }];
};

L['pos-2-dine-in'] = () => [{ scenario: opened, steps: [
  openStep('hotels'),
  { say: 'Guests sit at table T3. Tap “T3”.', at: (p) => table(p, 'T3') },
  { say: 'Set how many guests there are, then tap “Open Table”.', at: (p) => button(p, 'Open Table') },
  { say: 'Tap what the guests order. Here, Nyama Choma 1kg.', at: (p) => item(p, 'Nyama Choma 1kg') },
  { say: 'And Chips Masala.', at: (p) => item(p, 'Chips Masala') },
  { say: 'Chips Masala comes in two sizes, so the POS asks. Tap “Large” (KES 100 more).', at: (p) => p.getByRole('button', { name: /Large/ }) },
  { say: 'Tap “Add to Order”.', at: (p) => button(p, 'Add to Order') },
  { say: 'The order for T3 is on the right, with the size chosen. Press “Charge KES 1,850.00”.', at: (p) => charge(p) },
  { say: 'Cash is already chosen. The guest pays with KES 2,000: tap “2,000”.', at: (p) => p.getByRole('button', { name: '2,000', exact: true }) },
  { say: 'The POS works out the change: KES 150. Count it back to the guest.', at: (p) => p.getByText('Change', { exact: true }).locator('..'), act: 'show' },
  { say: 'Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
  success('Payment successful. The receipt shows on screen; with a receipt printer set up it prints. Press “New order” for the next table.'),
] }];

L['pos-2-scan-sale'] = () => [{ scenario: opened, setup: fullWidthShop, steps: [
  openStep('minimarts'),
  scan('Scan each item’s barcode with the scanner, into the scan box. Here, Fresh Milk 500ml.', '6161100000001'),
  { say: 'The milk is on the order. The customer wants two: tap “+”.', at: (p) => p.getByRole('button', { name: 'Increase' }).first() },
  scan('Scan the next item: Maize Flour 2kg.', '6161100000009'),
  { say: 'No barcode? Click “Show catalogue” to see every item.', at: (p) => p.getByRole('button', { name: /Show catalogue/ }) },
  { say: 'Tap the item. Here, White Bread 400g.', at: (p) => item(p, 'White Bread 400g') },
  { say: 'The order: two milks, the flour and the bread. Press “Charge KES 380.00”.', at: (p) => charge(p) },
  { say: 'Cash is already chosen. The customer pays with KES 500: tap “500”.', at: (p) => p.getByRole('button', { name: '500', exact: true }) },
  { say: 'The POS works out the change: KES 120.', at: (p) => p.getByText('Change', { exact: true }).locator('..'), act: 'show' },
  { say: 'Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
  success('Payment successful. The receipt shows on screen; press “New order” for the next customer.'),
] }];

L['pos-3-takeaway'] = () => [{ scenario: opened, steps: [
  openStep('hotels'),
  { say: 'For food to take away, tap “Takeaway” instead of a table.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first() },
  { say: 'Tap Chicken Burger. Items marked “Options” ask a question first.', at: (p) => item(p, 'Chicken Burger') },
  { say: 'Choose the spice: tap “Spicy”.', at: (p) => p.getByRole('button', { name: /Spicy/ }) },
  { say: 'Tap “Add to Order”.', at: (p) => button(p, 'Add to Order') },
  { say: 'To tell the kitchen something about an item, tap “+ Note” under it.', at: (p) => button(p, '+ Note').first() },
  { say: 'Tap a quick note, or type your own. Here, “No onions”.', at: (p) => button(p, 'No onions') },
  { say: 'Tap “Save note”. The note prints on the kitchen ticket and the receipt; it never changes the price.', at: (p) => button(p, 'Save note') },
  { say: 'Add a Masala Tea, then press “Charge KES 770.00”.', at: (p) => item(p, 'Masala Tea'), then: async (p) => { await p.waitForTimeout(300); await charge(p).click(); } },
  { say: 'The customer pays by card. Tap “Card”, take the card payment on the card machine.', at: (p) => p.getByRole('button', { name: /^\W*card$/i }) },
  { say: 'Then press “Confirm card payment”.', at: (p) => p.getByRole('button', { name: /Confirm card payment/i }) },
  success('Payment successful. Press “New order” for the next customer.'),
] }];

L['pos-3-weighed'] = () => [{ scenario: opened, setup: fullWidthShop, steps: [
  openStep('minimarts'),
  { say: 'Meat, fruit and vegetables are sold by the kilo. Click “Show catalogue”.', at: (p) => p.getByRole('button', { name: /Show catalogue/ }) },
  { say: 'Tap Tomatoes (per kg).', at: (p) => item(p, 'Tomatoes (per kg)') },
  { say: 'The POS asks for the weight. Read the scale and type it in kilos: 0.75 is 750 grams.', at: (p) => p.getByRole('heading', { name: 'Confirm weight' }).locator('..').locator('input[type="number"]'), act: 'type', value: '0.75' },
  { say: 'Tap “Add to order”.', at: (p) => button(p, 'Add to order') },
  { say: 'The order shows the weight and the price: 0.750 kg at KES 120 a kilo, KES 90.', at: (p) => p.getByTestId('weighed-qty').first().locator('xpath=ancestor::div[.//button][1]'), act: 'show' },
  { say: 'Next, Beef (per kg).', at: (p) => item(p, 'Beef (per kg)') },
  { say: 'The scale says 1.2 kilos. Type 1.2.', at: (p) => p.getByRole('heading', { name: 'Confirm weight' }).locator('..').locator('input[type="number"]'), act: 'type', value: '1.2' },
  { say: 'Tap “Add to order”.', at: (p) => button(p, 'Add to order') },
  { say: 'The total is KES 870. Press “Charge”.', at: (p) => charge(p) },
  { say: 'The customer gives the exact amount. Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
  success('Payment successful. Each weighed item is on the receipt with its weight.'),
] }];

L['pos-4-kitchen'] = () => [{ scenario: opened, steps: [
  openStep('hotels'),
  { say: 'Guests at T5 order now and pay when they finish. Tap “T5”.', at: (p) => table(p, 'T5') },
  { say: 'Tap “Open Table”.', at: (p) => button(p, 'Open Table') },
  { say: 'Add their order: Mbuzi Ribs…', at: (p) => item(p, 'Mbuzi Ribs') },
  { say: '…and Ugali.', at: (p) => item(p, 'Ugali') },
  { say: 'Press “Send to Kitchen”. The kitchen gets the order; the bill stays open.', at: (p) => p.getByRole('button', { name: /Send to Kitchen/ }) },
  { say: 'The button turns to “Sent to kitchen”. Go back to the tables with “← Tables”.', at: (p) => p.getByRole('button', { name: /Tables/ }).first(), wait: 900 },
  { say: 'T5 is orange: guests seated, two items, open. When they ask for the bill, tap “T5”.', at: (p) => table(p, 'T5') },
  { say: 'You see what they had and the total, KES 1,050. Tap “Resume order”.', at: (p) => button(p, 'Resume order') },
  { say: 'Press “Charge KES 1,050.00”.', at: (p) => charge(p) },
  { say: 'They pay the exact amount in cash. Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
  success('Payment successful. T5 is free again for the next guests.'),
] }];

L['pos-4-hold'] = () => [{ scenario: opened, setup: fullWidthShop, steps: [
  openStep('minimarts'),
  scan('A customer brings eggs. Scan them.', '6161100000003'),
  scan('And bread.', '6161100000004'),
  { say: 'They go back for something they forgot. Click “Hold order” so you can serve the next customer.', at: (p) => p.getByRole('button', { name: /Hold order/ }) },
  { say: 'The held sale waits at the top as “Order 1”, with its two items.', at: (p) => p.getByRole('button', { name: /^Order 1/ }).first(), act: 'show' },
  scan('Serve the next customer: scan their Water 1L.', '6161100000014'),
  { say: 'Press “Charge KES 70.00”.', at: (p) => charge(p) },
  { say: 'Exact cash. Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
  { say: 'Paid. Press “New order”.', at: (p) => button(p, 'New order'), wait: 1500 },
  { say: 'The first customer is back. Tap “Order 1” to bring their sale back.', at: (p) => p.getByRole('button', { name: /^Order 1/ }).first() },
  { say: 'The eggs and bread are back on the order. Scan anything they add, then charge as usual.', at: (p) => charge(p), act: 'show' },
] }];

const mpesaPay = (lead) => [
  { say: 'Tap “M-Pesa”.', at: (p) => p.getByRole('button', { name: /^\W*M-Pesa$/ }).first() },
  { say: 'Press “Initiate M-Pesa payment”.', at: (p) => p.getByRole('button', { name: /Initiate M-Pesa payment/ }) },
  { say: 'Type the customer’s M-Pesa number.', at: (p) => p.getByPlaceholder('7XX XXX XXX'), act: 'type', value: '712345678' },
  { say: 'Press “Send payment request”. The customer gets the M-Pesa prompt on their phone.', at: (p) => button(p, 'Send payment request') },
  { say: lead, at: (p) => p.getByText('Waiting for payment', { exact: true }), act: 'show', wait: 600 },
  { say: 'The customer typed their M-Pesa PIN: “Payment received”. The POS records the M-Pesa code with the sale.', at: (p) => p.getByText('Payment received', { exact: true }), act: 'show', wait: 3500 },
  success('Payment successful. Press “New order” for the next customer.'),
];
L['pos-5-mpesa'] = (biz) => (biz === 'hotels' ? [{ scenario: opened, steps: [
  openStep('hotels'),
  { say: 'Tap “Takeaway”.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first() },
  { say: 'Add the order: a Beef Burger…', at: (p) => item(p, 'Beef Burger') },
  { say: '…and a Passion Juice. Then press “Charge”.', at: (p) => item(p, 'Passion Juice'), then: async (p) => { await p.waitForTimeout(300); await charge(p).click(); } },
  ...mpesaPay('“Waiting for payment”: the POS waits up to a minute while the customer pays KES 1,000.'),
] }] : [{ scenario: opened, setup: fullWidthShop, steps: [
  openStep('minimarts'),
  scan('Scan the items: Cooking Oil 1L…', '6161100000012'),
  scan('…and Rice 1kg.', '6161100000010'),
  { say: 'Press “Charge KES 560.00”.', at: (p) => charge(p) },
  ...mpesaPay('“Waiting for payment”: the POS waits up to a minute while the customer pays KES 560.'),
] }]);

L['pos-6-split'] = (biz) => {
  const h = biz === 'hotels';
  const total = h ? '1,150' : '790';
  const cash = h ? '1000' : '500';
  return [{ scenario: opened, setup: shop(biz), steps: [
    openStep(biz),
    ...(h ? [
      { say: 'Tap “Takeaway”, then Half Chicken.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first(), then: async (p) => { await p.waitForTimeout(400); await item(p, 'Half Chicken').click(); } },
    ] : [
      scan('Scan the customer’s items: a tray of eggs…', '6161100000003'),
      scan('…and Cooking Oil 1L.', '6161100000012'),
    ]),
    { say: `Press “Charge KES ${total}.00”.`, at: (p) => charge(p) },
    { say: 'The customer pays part in cash and the rest by M-Pesa. Switch on “Split payment (by method)”.', at: (p) => p.getByText('Split payment (by method)').locator('..').locator('button').first() },
    { say: h ? 'Type the cash they give you: KES 1,000.' : 'Type the cash they give you: KES 500.', at: (p) => p.locator('input[placeholder="0.00"]').first(), act: 'type', value: cash },
    { say: 'Under “Add payment method”, tap “M-Pesa”. It takes the rest by itself.', at: (p) => p.getByRole('button', { name: /^\W*M-Pesa$/ }).last() },
    { say: 'Press “Send prompt” to send the M-Pesa prompt for that part.', at: (p) => p.getByTestId('split-stk') },
    { say: 'Type the customer’s M-Pesa number.', at: (p) => p.getByPlaceholder('7XX XXX XXX'), act: 'type', value: '722456789' },
    { say: 'Press “Send payment request”. When they pay, the M-Pesa part is marked paid.', at: (p) => button(p, 'Send payment request'),
      then: async (p) => { await p.getByText('Payment received', { exact: true }).waitFor({ timeout: 12000 }); await p.waitForTimeout(2200); } },
    { say: `Cash and M-Pesa add up to the total. Press “Charge KES ${total}.00”.`, at: (p) => p.getByRole('button', { name: /^Charge KES/ }).last() },
    success(h ? 'Payment successful. The sale is saved with both payments: KES 1,000 in cash and KES 150 by M-Pesa.' : 'Payment successful. The sale is saved with both payments: KES 500 in cash and KES 290 by M-Pesa.'),
  ] }];
};

L['pos-7-customer-discount'] = (biz) => {
  const h = biz === 'hotels';
  return [{ scenario: opened, setup: shop(biz), steps: [
    openStep(biz),
    ...(h ? [{ say: 'Tap “Takeaway”.', at: (p) => p.getByRole('button', { name: /Takeaway/ }).first() }] : []),
    { say: 'To put the customer’s name on the sale, click “Customer” on the top bar.', at: (p) => p.getByRole('button', { name: /Customer/ }).first() },
    { say: 'Type their name.', at: (p) => p.getByPlaceholder('Name'), act: 'type', value: h ? 'Grace Wambui' : 'Ann Chebet' },
    { say: 'And their phone number. It is used for the receipt and the M-Pesa prompt.', at: (p) => p.getByPlaceholder(/Phone/), act: 'type', value: h ? '0712345678' : '0723765432' },
    { say: 'Press “Use for this sale”.', at: (p) => button(p, 'Use for this sale') },
    h ? { say: 'Add the order: Tilapia Whole. Then press “Charge”.', at: (p) => item(p, 'Tilapia Whole'), then: async (p) => { await p.waitForTimeout(300); await charge(p).click(); } }
      : { say: 'Scan the items: a tray of eggs. Then press “Charge”.', at: (p) => scanBox(p), act: 'type', value: '6161100000003', then: async (p) => { await enter(p); await charge(p).click(); } },
    { say: 'To give a discount, open “Discount”.', at: (p) => p.getByText(/Discount$/).first() },
    { say: h ? 'Type the discount in shillings: KES 150.' : 'Type the discount in shillings: KES 50.', at: (p) => p.getByText(/Discount$/).first().locator('xpath=following::input[1]'), act: 'type', value: h ? '150' : '50' },
    { say: h ? 'The total due drops from KES 1,500 to KES 1,350.' : 'The total due drops from KES 450 to KES 400.', at: (p) => p.getByText('Total due', { exact: true }).locator('..'), act: 'show' },
    { say: 'Press “Confirm cash payment”.', at: (p) => p.getByRole('button', { name: /Confirm cash payment/ }) },
    success('Done. The receipt and the order history show the customer’s name and the discount.'),
  ] }];
};

L['pos-8-history'] = (biz) => {
  const h = biz === 'hotels';
  return [{ scenario: opened, setup: shop(biz), steps: [
    openStep(biz),
    { say: 'Click “Menu” on the top bar.', at: (p) => p.getByRole('button', { name: /Menu/ }).first() },
    { say: 'The POS menu has the reports, the history, the stock and the customers. Click “History”.', at: (p) => p.getByRole('button', { name: /History/ }).first(), wait: 800 },
    { say: 'Every sale of today at the branch, newest first, with how many and the total sales.', at: (p) => p.getByText(/orders today/).first().locator('..'), act: 'show', wait: 1000 },
    { say: 'Narrow the list: under “All payments”, choose “M-Pesa”.', at: (p) => p.getByTestId('history-filters').locator('select').nth(1), act: 'show',
      then: async (p) => { const sel = p.getByTestId('history-filters').locator('select').nth(1); const v = await sel.locator('option').evaluateAll((o) => (o.find((x) => /m-?pesa/i.test(x.textContent)) || {}).value); await sel.selectOption(v); await p.waitForTimeout(900); } },
    { say: 'Only the M-Pesa sales are left. Tap a sale to see it.', at: (p) => p.getByText(h ? /^#NG-/ : /^#KW-/).first() },
    { say: 'Its items, who sold it and how it was paid.', at: (p) => p.getByRole('button', { name: 'Reprint receipt' }).first().locator('..'), act: 'show', wait: 900 },
    { say: 'With a receipt printer set up, “Reprint receipt” prints a copy. A manager can also refund the sale here.', at: (p) => p.getByRole('button', { name: 'Reprint receipt' }).first(), act: 'show' },
    { say: 'To find one sale, type its number from the receipt in the search box and press “Search”.', at: (p) => p.getByPlaceholder('Order # …'), act: 'type', value: 'W104',
      then: async (p) => { await p.getByRole('button', { name: 'Search', exact: true }).click(); await p.waitForTimeout(900); } },
    { say: h ? 'There it is: sale NG-W104, paid by M-Pesa.' : 'There it is: sale KW-W104, paid by M-Pesa.', at: (p) => p.getByText(h ? '#NG-W104' : '#KW-W104').first().locator('..').locator('..'), act: 'show' },
  ] }];
};

L['pos-9-cash-out'] = (biz) => [{ scenario: opened, setup: shop(biz), steps: [
  openStep(biz),
  { say: 'Cash taken out of the drawer, like money sent to the bank, is recorded so the drawer still adds up. Click “Float”.', at: (p) => p.getByRole('button', { name: /Float/ }).first() },
  { say: '“Cash In” is money put into the drawer, like extra change; “Cash Out” is money taken out. Tap “Cash Out”.', at: (p) => p.getByRole('button', { name: /Cash Out/ }) },
  { say: 'Type the amount: KES 3,000.', at: (p) => p.getByPlaceholder('e.g. 500'), act: 'type', value: '3000' },
  { say: 'Say why. Every cash in or out needs a reason.', at: (p) => p.getByTestId('float-reason'), act: 'type', value: 'Taken to the bank' },
  { say: 'Click “Record”. As the owner you approve it yourself; a cashier needs a manager’s PIN for a cash out.', at: (p) => p.getByTestId('float-record') },
  // The POS closes the box as soon as it is saved (CashierScreen onFloatRecorded), so its "Recorded" screen never shows.
  { say: 'Saved: the box closes and you are back on the POS. When you close the shift, the expected cash is KES 3,000 less.', at: (p) => p.getByRole('button', { name: /Float/ }).first(), act: 'show', wait: 900 },
] }];

L['pos-10-expense'] = (biz) => {
  const h = biz === 'hotels';
  return [{ scenario: opened, setup: shop(biz), steps: [
    openStep(biz),
    { say: 'Paid for something with money from the drawer? Record it as an expense. Click “Expense”.', at: (p) => p.getByRole('button', { name: /Expense/ }).first() },
    { say: 'Choose the type of expense: “Supplies”.', at: (p) => p.getByTestId('expense-type'), act: 'show',
      then: async (p) => { await p.getByTestId('expense-type').selectOption({ label: 'Supplies' }); } },
    { say: 'Say what it was for.', at: (p) => p.getByPlaceholder('e.g. Gas refill'), act: 'type', value: h ? 'Charcoal, 2 bags' : 'Carrier bags' },
    { say: h ? 'Type the amount: KES 1,200.' : 'Type the amount: KES 600.', at: (p) => p.getByPlaceholder('e.g. 500'), act: 'type', value: h ? '1200' : '600' },
    { say: 'It was paid in cash from the drawer, so leave “Paid with” on cash. Paid by M-Pesa, it comes off the M-Pesa total instead.', at: (p) => p.getByTestId('expense-method'), act: 'show' },
    { say: 'Click “Record”. As the owner you approve it yourself; a cashier needs a manager’s PIN.', at: (p) => p.getByRole('button', { name: 'Record', exact: true }) },
    { say: '“Expense recorded”. It shows under Expenses on the dashboard, and the drawer’s expected cash is that much lower.', at: (p) => p.getByRole('heading', { name: 'Expense recorded' }).locator('..'), act: 'show', wait: 900 },
  ] }];
};

// The shift's figures (api/pos.cjs: float KES 2,000 and its seven sales).
const FIG = { hotels: { cash: '8470', card: '550', mpesa: '6020', cashT: '8,470' }, minimarts: { cash: '3807', card: '500', mpesa: '1565', cashT: '3,807' } };
const field = (p, label) => p.getByText(label, { exact: false }).locator('xpath=following::input[1]').first();
L['pos-11-close-shift'] = (biz) => {
  const f = FIG[biz];
  return [{ scenario: opened, setup: shop(biz), steps: [
    openStep(biz),
    { say: 'At the end of your shift, click “End Shift”.', at: (p) => p.getByRole('button', { name: /End Shift/ }).first() },
    { say: 'Count all the cash in the drawer, the opening float too, and type it.', at: (p) => p.getByPlaceholder('e.g. 12500'), act: 'type', value: f.cash },
    { say: 'Add up the card slips and type the card total.', at: (p) => field(p, 'Card total'), act: 'type', value: f.card },
    { say: 'Check the M-Pesa messages and type the M-Pesa total.', at: (p) => field(p, 'M-Pesa total'), act: 'type', value: f.mpesa },
    { say: 'If anything does not match, write why under “Notes”. Then click “Close Shift”.', at: (p) => button(p, 'Close Shift') },
    { say: `Shift closed. Expected cash KES ${f.cashT}, counted KES ${f.cashT}: no difference.`, at: (p) => p.getByText('Variance', { exact: true }).locator('xpath=ancestor::div[1]/..'), act: 'show', wait: 900 },
    { say: 'The shift now waits for a manager to check it: “Manager: confirm now”, or later from the dashboard.', at: (p) => p.getByTestId('shift-awaiting'), act: 'show' },
  ] }];
};

L['pos-12-confirm-z'] = (biz) => {
  const f = FIG[biz];
  const closeIt = async (p) => {
    if (biz === 'minimarts') await fullWidthShop(p);
    await darkPos(p);
    await openPos(p).click(); await p.waitForTimeout(2500);
    await p.getByRole('button', { name: /End Shift/ }).first().click();
    await p.getByPlaceholder('e.g. 12500').fill(f.cash);
    await field(p, 'Card total').fill(f.card); await field(p, 'M-Pesa total').fill(f.mpesa);
    await button(p, 'Close Shift').click(); await p.getByTestId('shift-awaiting').waitFor();
  };
  return [{ scenario: opened, setup: closeIt, steps: [
    { say: 'The shift is closed and waits for a manager. A manager signed in on the POS clicks “Manager: confirm now”.', at: (p) => p.getByTestId('confirm-now') },
    { say: 'The manager counts every payment method again and types what they find beside the cashier’s figure. Cash:', at: (p) => p.getByTestId('confirm-cash'), act: 'type', value: f.cash },
    { say: 'Card:', at: (p) => p.getByTestId('confirm-card'), act: 'type', value: f.card },
    { say: 'And M-Pesa. Where a figure differs, the POS asks why.', at: (p) => p.getByTestId('confirm-mpesa'), act: 'type', value: f.mpesa },
    { say: 'Click “Confirm shift”.', at: (p) => button(p, 'Confirm shift') },
    { say: 'Confirmed: each method, counted against what the POS recorded.', at: (p) => p.getByTestId('shift-confirmed'), act: 'show', wait: 900 },
    { say: 'Click “Done”. The Z report opens.', at: (p) => button(p, 'Done') },
    { say: 'The Z report is the day’s end summary for the branch. Today is chosen; click “Generate”.', at: (p) => button(p, 'Generate'), wait: 800 },
    { say: 'It shows the day’s sales: orders, voids, VAT and total revenue, then the expenses.', at: (p) => p.locator('.zreport-print'), act: 'show', part: [0, 0.42], wait: 1200 },
    { say: 'Further down: each payment method, the cash reconciliation and the top items.', at: (p) => p.locator('.zreport-print').getByText('Payment breakdown', { exact: false }), act: 'show' },
    { say: 'Click “Print” for a paper copy. Close the report with ✕: you are signed out of the POS and back on the dashboard.', at: (p) => button(p, 'Print', false).first(), act: 'show' },
  ] }];
};

module.exports = (biz, id) => {
  const order = ORDER[biz]; const n = order.indexOf(id) + 1;
  if (!n) throw new Error(`no web POS lesson ${id} for ${biz}`);
  const next = order[n] ? TITLES[order[n]] : undefined;
  return { id, series: SERIES, n, title: TITLES[id], ...(next ? { next } : {}), segments: L[id](biz) };
};
module.exports.ORDER = ORDER;
