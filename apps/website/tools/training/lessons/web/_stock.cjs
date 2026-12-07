// The web lessons of the "Stock" series (stock-), for both business types: stock levels (the Inventory page: restock,
// correct, the low-stock level, history), Ingredients (restaurants), Suppliers and what you owe them, Purchase Orders and
// receiving, Transfers, Other branches, Stock Counts, Wastage and Expiry. Each lesson file in lessons/web/<biz>/<id>.cjs is
// `module.exports = require('../_stock.cjs')('<biz>', '<id>')`.
//
// The names and figures the subtitles quote come from the demo business itself (../../../web-shots/api/stock.cjs builds
// the stock of each business), so they match the screen. Lessons that work on one branch's stock open with that branch
// picked (scenario.branch), as an owner would pick it in the branch picker.
const path = require('path');
const { makeServer } = require(path.join(__dirname, '..', '..', '..', 'web-shots', 'api', 'index.cjs'));

// ── Locators ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const side = (p) => p.getByTestId('dashboard-sidebar');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const group = (p, name) => side(p).getByRole('button', { name, exact: true });
const link = (p, name) => side(p).getByRole('link', { name: new RegExp('^' + esc(name) + '(\\s|$)') });
const main = (p) => p.locator('main');
const row = (p, text) => main(p).locator('tr', { hasText: text }).first();
const modal = (p) => p.locator('div.fixed.inset-0').last();
const btn = (scope, name) => scope.getByRole('button', { name, exact: true });
const drawer = (p) => p.locator('div.fixed.right-0').last();
// Window prompts and confirms (write off, hand in, post): say yes, keeping what the prompt offers.
const acceptDialogs = async (p) => { p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined).catch(() => {})); };

// ── The business's own words and figures ─────────────────────────────────────────────────────────────────────────────
const kes = (n) => `KES ${Math.round(n).toLocaleString('en-KE')}`;
function facts(biz) {
  const S = makeServer(biz, { as: 'owner', branch: 'br-1' }); const D = S.D;
  const hotel = biz === 'hotels';
  const ahead = (days) => D.ymd(new Date(+D.now + days * 864e5));
  const ing = (name) => D.ext.stock.ingredients.find((i) => i.name === name);
  const H = () => ({
    hotel, b1: 'Ngong Road', b2: 'Westlands', manager: 'Achieng', ahead,
    group: 'Inventory', invLink: 'Bar & Packaged Stock',
    // Inventory page
    lowItem: ['Soda 500ml', 9, 24], okItem: ['Water 500ml', 42],
    restock: { name: 'Soda 500ml', search: 'soda', before: 9, add: 48, after: 57, note: 'Coca-Cola Beverages delivery', from: 'Coca-Cola' },
    correct: { name: 'Water 500ml', search: 'water', before: 42, to: 40, unit: 'bottles' },
    thresh: { name: 'Water 500ml', search: 'water', before: 24, to: 30 },
    history: { name: 'Soda 500ml', search: 'soda' },
    // Suppliers
    newSup: { name: 'Shamba Fresh Produce', contact: 'Joseph Kariuki', phone: '+254 722 418 905', notes: 'Vegetables. Delivers Monday and Thursday; pays in 14 days.' },
    billSup: { name: 'Unga Ltd', grn: 'GRN-0008', value: 10500, inv: 'UL-205118', what: 'flour and rice' },
    paySup: { name: 'Mama Fua Butchery', bill: 'MF-1219', owed: 28500, ref: 'SKL4H7Q2XP' },
    // Purchase orders
    po: { sup: 'Wakulima Market Traders', search: 'onion', item: 'Onions', qty: 20, cost: ing('Onions').unit_cost, unit: 'kg' },
    rcv: { po: 'PO-0010', sup: 'Mama Fua Butchery', lines: [['Goat meat', 25, 25, 'kg'], ['Beef', 15, 12, 'kg']], note: 'Driver: Kamau. 3 kg of beef to follow', partial: true },
    // Transfers
    send: { item: 'Water 500ml', qty: 12, note: 'Westlands is low on water' },
    take: { trf: 'TRF-0004', lines: [['Soda 500ml', 24, 22]], note: '2 bottles broken on the way' },
    // Other branches (as the branch manager)
    ask: { search: 'soda', item: 'Soda 500ml', there: 36, here: 9, qty: 24, note: 'For the weekend' },
    answer: { item: 'Water 500ml', qty: 12, note: 'Weekend rush — our cooler is nearly empty' },
    // Counts, wastage, expiry
    count: { note: 'Bar fridge count', lines: [['Soda 500ml', 9], ['Water 500ml', 41]] },
    waste: { search: 'tomato', item: 'Tomatoes', ingredient: true, qty: 2, unit: 'kg', reason: 'spoiled', reasonLabel: 'Spoiled / gone off', note: 'Soft after the hot weekend' },
    expired: { item: 'Fresh milk', batch: 'BD-2219', left: '2 litres' },
    batch: { search: 'chicken', item: 'Whole chicken', ingredient: true, qty: 10, unit: 'pieces', days: 4, no: 'KC-7790' },
  });
  const M = () => ({
    hotel, b1: 'Kahawa West', b2: 'Githurai', manager: 'Njeri', ahead,
    group: 'Stock', invLink: 'Inventory',
    lowItem: ['Milk 1L', 9, 20], okItem: ['Fresh Milk 500ml', 48], outItem: 'Brown Bread 600g',
    restock: { name: 'Milk 1L', search: 'milk 1l', before: 9, add: 24, after: 33, note: 'Brookside Dairy delivery', from: 'Brookside' },
    correct: { name: 'Sugar 1kg', search: 'sugar', before: 12, to: 11, unit: 'packets' },
    thresh: { name: 'Bar Soap 800g', search: 'soap', before: 10, to: 6 },
    history: { name: 'Fresh Milk 500ml', search: 'fresh milk' },
    newSup: { name: 'Mlima Bakers', contact: 'Grace Wambui', phone: '+254 733 209 114', notes: 'Bread every morning by 6. Pays in 7 days.' },
    billSup: { name: 'Office & POS Supplies', grn: 'GRN-0006', value: 1800, inv: 'OTS-1150', what: '40 receipt rolls' },
    paySup: { name: 'Mumias Sugar', bill: 'MSC-66310', owed: 13800, ref: 'SKM2P8R4TD' },
    po: { sup: 'Nairobi Packaging Ltd', search: 'large', item: 'Carrier bags (large)', qty: 1000, cost: ing('Carrier bags (large)').unit_cost, unit: 'pieces' },
    rcv: { po: 'PO-0008', sup: 'Office & POS Supplies', lines: [['Receipt rolls (80mm)', 40, 40, 'pieces'], ['Price labels (roll)', 10, 10, 'pieces']], note: 'Driver: Otieno', partial: false },
    send: { item: 'Tomatoes (per kg)', qty: 5, note: 'Githurai is low on tomatoes' },
    take: { trf: 'TRF-0005', lines: [['Sugar 1kg', 10, 10], ['Water 1L', 12, 12]], note: '' },
    ask: { search: 'eggs', item: 'Eggs (tray of 30)', there: 6, here: 4, qty: 3, note: 'Our delivery comes on Tuesday' },
    answer: { item: 'White Bread 400g', qty: 10, note: 'Our bakery delivery is late' },
    count: { note: 'Dairy fridge count', cat: 'Dairy and eggs', lines: [['Fresh Milk 500ml', 47], ['Milk 1L', 9], ['Eggs (tray of 30)', 4]] },
    waste: { search: 'white bread', item: 'White Bread 400g', ingredient: false, qty: 2, unit: 'loaves', reason: 'damaged', reasonLabel: 'Damaged / dropped', note: 'Crushed in the delivery crate' },
    expired: { item: 'Milk 1L', batch: 'BD-55120', left: '3' },
    batch: { search: 'eggs', item: 'Eggs (tray of 30)', ingredient: false, qty: 4, unit: 'trays', days: 14, no: 'KE-315' },
  });
  return hotel ? H() : M();
}

// ── The lessons ──────────────────────────────────────────────────────────────────────────────────────────────────────
const SERIES = 'Stock';
const OWNER = { as: 'owner', branch: 'br-1' };
// Open the stock group, then its link (a minimart's Inventory is a top-level link: one step).
const openInv = (F) => (F.hotel
  ? [{ say: 'Stock is under “Inventory” on the left. Open it.', at: (p) => group(p, 'Inventory'), wait: 900 },
     { say: 'Tap “Bar & Packaged Stock”: the drinks and packaged goods you sell as they come.', at: (p) => link(p, 'Bar & Packaged Stock'), wait: 300 }]
  : [{ say: 'Tap “Inventory” on the left.', at: (p) => link(p, 'Inventory'), wait: 900 }]);
const openStock = (F, label, say) => [
  { say: `Open “${F.group}” on the left.`, at: (p) => group(p, F.group), wait: 900 },
  { say: say || `Tap “${label}”.`, at: (p) => link(p, label), wait: 300 },
];

const ORDER = [
  ['levels', 'Check stock levels'], ['restock', 'Add a delivery to stock'], ['correct', 'Correct a stock figure'],
  ['threshold', 'Set a low-stock level'], ['history', 'See an item’s stock history'],
  ['ingredients', 'See your ingredients', 'hotel'], ['add-ingredient', 'Add an ingredient', 'hotel'], ['adjust-ingredient', 'Add or remove ingredient stock', 'hotel'],
  ['supplier', 'Add a supplier'], ['bill', 'Bill a supplier’s delivery'], ['pay', 'Pay a supplier'],
  ['po', 'Create a purchase order'], ['receive', 'Receive a delivery'],
  ['transfer', 'Send stock to another branch'], ['receive-transfer', 'Receive a transfer'],
  ['ask', 'Ask another branch for stock'], ['answer', 'Answer a branch’s request'],
  ['count', 'Count your stock'], ['post-count', 'Review and post a count'],
  ['wastage', 'Record wastage'], ['expiry', 'Write off expired stock'], ['batch', 'Add a batch with its expiry date'],
];

function build(F) {
  const L = {};
  const sup = (p) => modal(p);
  // 1. Stock levels
  L.levels = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openInv(F),
    { say: `The figures are for the branch picked at the top: ${F.b1}.`, at: (p) => p.getByTestId('branch-picker'), act: 'show', wait: 900 },
    { say: 'The cards count your items: in stock, low, out of stock, and not tracked.', at: (p) => main(p).locator('div.grid').first(), act: 'show' },
    ...(F.hotel
      ? [{ say: '“Untracked” items are dishes made to order. Their ingredients are counted instead, under “Ingredients”.', at: (p) => main(p).getByRole('button', { name: /^Untracked/ }), act: 'show' }]
      : [{ say: 'Tap “Out of stock” to see what has run out.', at: (p) => main(p).getByRole('button', { name: /^Out of stock/ }) },
         { say: `${F.outItem} has none left. Order more soon.`, at: (p) => row(p, F.outItem), act: 'show', wait: 600 }]),
    { say: 'Tap “Low stock” to see only what is running low.', at: (p) => main(p).getByRole('button', { name: /^Low stock/ }) },
    { say: `${F.lowItem[0]} is down to ${F.lowItem[1]}. That is at or under its low level of ${F.lowItem[2]}, so it shows in amber.`, at: (p) => row(p, F.lowItem[0]), act: 'show', wait: 600 },
    { say: 'Tap “Clear filter” to see everything again.', at: (p) => main(p).getByRole('button', { name: /^Clear filter/ }) },
    { say: 'Search finds one item fast.', at: (p) => main(p).getByPlaceholder('Search products…'), act: 'type', value: F.okItem[0].split(' ')[0].toLowerCase() },
    { say: `${F.okItem[0]}: ${F.okItem[1]} in stock at ${F.b1}.`, at: (p) => row(p, F.okItem[0]), act: 'show', wait: 600 },
  ] }] };

  // 2. Restock
  const R = F.restock;
  L.restock = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openInv(F),
    { say: `Search for the item. Here, “${R.search}”.`, at: (p) => main(p).getByPlaceholder('Search products…'), act: 'type', value: R.search, wait: 900 },
    { say: `${R.name} has ${R.before} left. A delivery of ${R.add} came in. Tap “Adjust”.`, at: (p) => btn(row(p, R.name), 'Adjust') },
    { say: 'Choose “Restock”: stock received from a supplier.', at: (p) => modal(p).getByRole('button', { name: /^Restock/ }) },
    { say: `Type how many came in: ${R.add}.`, at: (p) => modal(p).locator('input[type=number]'), act: 'type', value: String(R.add) },
    { say: `ZapTill shows the new figure: ${R.before} becomes ${R.after}.`, at: (p) => modal(p).getByText('Stock after adjustment').locator('..'), act: 'show' },
    { say: 'Add a reason, like who delivered it.', at: (p) => modal(p).getByPlaceholder('e.g. Supplier delivery, damaged goods...'), act: 'type', value: R.note },
    { say: 'Tap “Save adjustment”.', at: (p) => btn(modal(p), 'Save adjustment') },
    { say: `${R.name} now shows ${R.after}. The POS sells from the new figure.`, at: (p) => row(p, R.name), act: 'show', wait: 1200 },
  ] }] };

  // 3. Correction
  const C = F.correct;
  L.correct = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openInv(F),
    { say: `Search for the item. Here, “${C.search}”.`, at: (p) => main(p).getByPlaceholder('Search products…'), act: 'type', value: C.search, wait: 900 },
    { say: `The system says ${C.before}, but the shelf has ${C.to}. Tap “Adjust”.`, at: (p) => btn(row(p, C.name), 'Adjust') },
    { say: 'Choose “Correction”. It sets the exact count after you check the shelf.', at: (p) => modal(p).getByRole('button', { name: /^Correction/ }) },
    { say: `Type what you counted: ${C.to}.`, at: (p) => modal(p).locator('input[type=number]'), act: 'type', value: String(C.to) },
    { say: `${C.before} becomes ${C.to}.`, at: (p) => modal(p).getByText('Stock after adjustment').locator('..'), act: 'show' },
    { say: 'Say why, so the record is clear later.', at: (p) => modal(p).getByPlaceholder('e.g. Supplier delivery, damaged goods...'), act: 'type', value: 'Shelf count' },
    { say: 'Tap “Save adjustment”.', at: (p) => btn(modal(p), 'Save adjustment') },
    { say: `${C.name} now shows ${C.to}. The change is kept in its history.`, at: (p) => row(p, C.name), act: 'show', wait: 1200 },
  ] }] };

  // 4. Threshold
  const T = F.thresh;
  L.threshold = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openInv(F),
    { say: '“Threshold” is the low-stock level. At or under it, an item shows as low.', at: (p) => main(p).getByRole('columnheader', { name: 'Threshold' }), act: 'show', wait: 900 },
    { say: `Search for the item. Here, “${T.search}”.`, at: (p) => main(p).getByPlaceholder('Search products…'), act: 'type', value: T.search },
    { say: `${T.name} warns at ${T.before}. Tap the number to change it.`, at: (p) => row(p, T.name).getByTitle('Click to edit reorder threshold'), wait: 600 },
    { say: `Type the new level: ${T.to}.`, at: (p) => row(p, T.name).locator('input[type=number]'), act: 'type', value: String(T.to) },
    { say: 'Press Enter to save it.', at: (p) => row(p, T.name).locator('input[type=number]'), act: 'show', then: (p) => p.keyboard.press('Enter') },
    { say: `${T.name} now warns at ${T.to}. The level is for this branch only.`, at: (p) => row(p, T.name), act: 'show', wait: 1200 },
  ] }] };

  // 5. History
  const Hs = F.history;
  L.history = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openInv(F),
    { say: `Search for the item. Here, “${Hs.search}”.`, at: (p) => main(p).getByPlaceholder('Search products…'), act: 'type', value: Hs.search, wait: 900 },
    { say: 'Tap “History”.', at: (p) => btn(row(p, Hs.name), 'History') },
    { say: `“Stock history” lists every change to ${Hs.name}, newest first.`, at: (p) => drawer(p), act: 'show', wait: 1200 },
    { say: 'Each sale on the POS takes stock off.', at: (p) => drawer(p).locator('.divide-y > div', { hasText: 'Sale' }).first(), act: 'show' },
    { say: 'A delivery adds it back, with who delivered it.', at: (p) => drawer(p).locator('.divide-y > div', { hasText: 'Restock' }).first(), act: 'show' },
    { say: 'On the right: how much changed, and what was left after.', at: (p) => drawer(p).locator('.divide-y > div').first().locator('div.text-right'), act: 'show' },
    { say: 'Tap ✕ to close it.', at: (p) => drawer(p).getByRole('button', { name: '✕' }) },
  ] }] };

  if (F.hotel) {
    // 6. Ingredients
    L.ingredients = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
      ...openStock(F, 'Ingredients', 'Tap “Ingredients”: the raw supplies your kitchen cooks with.'),
      { say: 'When a dish sells, its recipe takes its ingredients off stock.', at: (p) => main(p).locator('h1').first().locator('..'), act: 'show', wait: 900 },
      { say: 'This shows how many are low or out.', at: (p) => main(p).getByText(/low\/out of stock/), act: 'show' },
      { say: 'Onions: 3.5 kg left, under their reorder level of 8 kg. They show “LOW”.', at: (p) => row(p, 'Onions'), act: 'show' },
      { say: 'Dhania has run out: “OUT” in red.', at: (p) => row(p, 'Dhania'), act: 'show' },
      { say: 'Choose a category to see only those. Here, “Meat & Poultry”.', at: (p) => main(p).locator('select').first(), act: 'show', then: (p) => main(p).locator('select').first().selectOption('Meat & Poultry') },
      { say: 'Beef: 7.5 kg, at KES 600 a kilo.', at: (p) => row(p, 'Beef'), act: 'show', then: (p) => row(p, 'Beef').hover() },
      { say: 'Tap “History” to see what used it.', at: (p) => btn(row(p, 'Beef'), 'History') },
      { say: 'Each sale takes off what its recipe uses. Deliveries add to it.', at: (p) => modal(p).locator('div').first(), act: 'show', wait: 1200 },
    ] }] };
    // 7. Add an ingredient
    L['add-ingredient'] = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
      ...openStock(F, 'Ingredients'),
      { say: 'Tap “+ Add Ingredient”.', at: (p) => btn(main(p), '+ Add Ingredient'), wait: 900 },
      { say: 'Type its name.', at: (p) => modal(p).getByPlaceholder('e.g. Maize Flour, Kales, Cooking Oil…'), act: 'type', value: 'Sukuma wiki' },
      { say: 'Choose its category: “Produce”.', at: (p) => modal(p).locator('select').nth(0), act: 'show', then: (p) => modal(p).locator('select').nth(0).selectOption('Produce') },
      { say: 'Choose the unit you buy and count it in: “bunches”.', at: (p) => modal(p).locator('select').nth(1), act: 'show', then: (p) => modal(p).locator('select').nth(1).selectOption('bunches') },
      { say: 'Type what one bunch costs: KES 30. Costs show what each dish costs you.', at: (p) => modal(p).getByPlaceholder('0.00'), act: 'type', value: '30' },
      { say: 'A note helps whoever buys it.', at: (p) => modal(p).getByPlaceholder('e.g. Keep refrigerated, buy from Wakulima…'), act: 'type', value: 'Buy fresh every morning' },
      { say: 'Tap “Add Ingredient”.', at: (p) => btn(modal(p), 'Add Ingredient') },
      { say: 'Find it in the list.', at: (p) => main(p).getByPlaceholder('Search ingredients…'), act: 'type', value: 'sukuma', wait: 900 },
      { say: 'Sukuma wiki is added, with no stock yet. Put in what you have with “Adjust”.', at: (p) => row(p, 'Sukuma wiki'), act: 'show', wait: 600 },
    ] }] };
    // 8. Adjust ingredient stock
    L['adjust-ingredient'] = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
      ...openStock(F, 'Ingredients'),
      { say: 'Search for the ingredient. Here, “onion”.', at: (p) => main(p).getByPlaceholder('Search ingredients…'), act: 'type', value: 'onion', wait: 900, then: (p) => row(p, 'Onions').hover() },
      { say: 'Onions are low: 3.5 kg. 10 kg came from the market. Tap “Adjust”.', at: (p) => btn(row(p, 'Onions'), 'Adjust') },
      { say: '“Add” puts stock in, “Remove” takes it out, and “Set” puts in the exact figure after a count.', at: (p) => btn(modal(p), 'add').locator('..'), act: 'show' },
      { say: 'Keep “Add”, and type 10.', at: (p) => modal(p).locator('input[type=number]').first(), act: 'type', value: '10' },
      { say: 'Say where it came from.', at: (p) => modal(p).getByPlaceholder('e.g. Spoilage, Stock count correction…'), act: 'type', value: 'Wakulima Market delivery' },
      { say: 'The reorder level for this branch is here too: 8 kg.', at: (p) => modal(p).locator('input[type=number]').last(), act: 'show' },
      { say: 'Tap “Apply”.', at: (p) => btn(modal(p), 'Apply') },
      { say: 'Onions now show 13.5 kg, no longer low.', at: (p) => row(p, 'Onions'), act: 'show', wait: 1200 },
    ] }] };
  }

  // 9. Add a supplier
  const NS = F.newSup;
  L.supplier = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Suppliers'),
    { say: 'At the top: what you owe suppliers, what is overdue, and what falls due in the next 7 days.', at: (p) => p.getByTestId('payables-summary'), act: 'show', wait: 900 },
    { say: 'Tap “+ Add Supplier”.', at: (p) => btn(main(p), '+ Add Supplier') },
    { say: 'Type the supplier’s name.', at: (p) => modal(p).getByPlaceholder('e.g. Naivas Distributors'), act: 'type', value: NS.name },
    { say: 'Who you deal with there.', at: (p) => modal(p).getByPlaceholder('John Doe'), act: 'type', value: NS.contact },
    { say: 'Their phone number.', at: (p) => modal(p).getByPlaceholder('+254…'), act: 'type', value: NS.phone },
    { say: 'Notes: what they bring, when, and how you pay them.', at: (p) => modal(p).getByPlaceholder('Payment terms, delivery schedule…'), act: 'type', value: NS.notes },
    { say: 'Tap “Add Supplier”.', at: (p) => btn(modal(p), 'Add Supplier') },
    { say: `${NS.name} is in the list. Choose it when you order or receive stock.`, at: (p) => row(p, NS.name), act: 'show', wait: 1200 },
  ] }] };

  // 10. Bill a delivery
  const B = F.billSup;
  L.bill = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Suppliers'),
    { say: `Find ${B.name} and tap “Account”.`, at: (p) => btn(row(p, B.name), 'Account'), wait: 900 },
    { say: `“Deliveries not billed yet”: ${B.grn} brought ${B.what}, worth ${kes(B.value)} at cost. No bill is entered for it.`, at: (p) => p.getByTestId('unbilled'), act: 'show', wait: 900 },
    { say: 'When their invoice arrives, tap “Bill it”.', at: (p) => btn(p.getByTestId('unbilled'), 'Bill it') },
    { say: 'Type their invoice number.', at: (p) => modal(p).getByPlaceholder('e.g. INV-2231'), act: 'type', value: B.inv },
    { say: 'The amount comes from the delivery. Change it if the invoice is different.', at: (p) => modal(p).getByLabel('Amount'), act: 'show' },
    { say: '“Pay within” sets the due date. Here, 30 days.', at: (p) => modal(p).getByLabel('Pay within'), act: 'show' },
    { say: 'Tap “Save bill”.', at: (p) => btn(modal(p), 'Save bill') },
    { say: `The bill is listed, with invoice ${B.inv}.`, at: (p) => row(p, B.inv), act: 'show', wait: 1200 },
    { say: `You now owe ${B.name} ${kes(B.value)}.`, at: (p) => p.getByTestId('supplier-account').locator('div.grid').first(), act: 'show' },
  ] }] };

  // 11. Pay a supplier
  const P = F.paySup;
  L.pay = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Suppliers'),
    { say: `${P.name} is owed ${kes(P.owed)}, and it is overdue.`, at: (p) => row(p, P.name), act: 'show', wait: 900 },
    { say: 'Tap “Account”.', at: (p) => btn(row(p, P.name), 'Account') },
    { say: 'The account shows what you owe, what is late, and what is due soon.', at: (p) => p.getByTestId('supplier-account').locator('div.grid').first(), act: 'show', wait: 900 },
    { say: `Their bill, invoice ${P.bill}, says how many days late it is.`, at: (p) => row(p, P.bill), act: 'show' },
    { say: 'You paid them today. Tap “Record payment”.', at: (p) => p.getByTestId('record-payment') },
    { say: 'It picks the oldest bill, and the full amount owed.', at: (p) => modal(p).getByLabel('For'), act: 'show' },
    { say: 'You paid by M-Pesa.', at: (p) => modal(p).getByLabel('How'), act: 'show' },
    { say: 'Type the M-Pesa code, so you can find it later.', at: (p) => modal(p).getByPlaceholder('M-Pesa code, cheque no.'), act: 'type', value: P.ref },
    { say: 'Tap “Record payment”.', at: (p) => btn(modal(p), 'Record payment') },
    { say: `The bill is paid. You owe ${P.name} nothing now.`, at: (p) => p.getByTestId('supplier-account').locator('div.grid').first(), act: 'show', wait: 1200 },
  ] }] };

  // 12. Create a purchase order
  const O = F.po;
  L.po = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Purchase Orders', 'Tap “Purchase Orders”: what you order from suppliers.'),
    { say: 'Tap “+ New PO”.', at: (p) => btn(main(p), '+ New PO'), wait: 900 },
    { say: `Choose the supplier: ${O.sup}.`, at: (p) => modal(p).locator('select').nth(1), act: 'show', then: (p) => modal(p).locator('select').nth(1).selectOption({ label: O.sup }) },
    { say: `Search for what you need. Here, “${O.search}”.`, at: (p) => modal(p).getByPlaceholder('Search ingredient…'), act: 'type', value: O.search },
    { say: `Tap “${O.item}”.`, at: (p) => modal(p).locator('button', { hasText: O.item }).first() },
    { say: `Type how much: ${O.qty.toLocaleString('en-KE')} ${O.unit}.`, at: (p) => modal(p).locator('input[type=number][placeholder="0"]').first(), act: 'type', value: String(O.qty) },
    { say: `The last price paid fills in: ${kes(O.cost)} each. Change it if the price changed.`, at: (p) => modal(p).locator('input[placeholder="0.00"]').first(), act: 'show' },
    { say: `The total so far: ${kes(O.cost * O.qty)}.`, at: (p) => modal(p).getByText('Estimated Total').locator('..'), act: 'show' },
    { say: 'Tap “Create Draft PO”.', at: (p) => btn(modal(p), 'Create Draft PO') },
    { say: 'The new order is at the top, as a draft. Tap it.', at: (p) => main(p).locator('div.cursor-pointer', { hasText: 'Draft' }).first(), wait: 1200 },
    { say: 'Send it to the supplier, then tap “Mark as Ordered”. It waits there until the goods come.', at: (p) => btn(main(p), 'Mark as Ordered') },
  ] }] };

  // 13. Receive a delivery (GRN)
  const G = F.rcv;
  L.receive = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Purchase Orders'),
    { say: 'Tap “Ordered”: the orders you are waiting for.', at: (p) => btn(main(p), 'Ordered'), wait: 900 },
    { say: `${G.po} from ${G.sup} has arrived. Tap it.`, at: (p) => main(p).locator('div.cursor-pointer', { hasText: G.po }).first(), wait: 600 },
    { say: 'Here is what you ordered.', at: (p) => main(p).getByText('Line Total').locator('xpath=ancestor::table[1]'), act: 'show', wait: 600 },
    { say: 'Tap “Receive Goods”.', at: (p) => btn(main(p), 'Receive Goods') },
    ...G.lines.map(([name, ordered, got, unit]) => ({
      say: got === ordered ? `All ${ordered} ${unit} of ${name.toLowerCase()} came. Type ${got}.` : `Only ${got} ${unit} of ${name.toLowerCase()} came. Type ${got}; the rest stays on order.`,
      at: (p) => modal(p).getByPlaceholder(`up to ${ordered}`), act: 'type', value: String(got) })),
    { say: 'Add a note for the record.', at: (p) => modal(p).getByPlaceholder('e.g. Partial delivery, driver: Kamau…'), act: 'type', value: G.note },
    { say: 'Tap “Confirm Receipt”. The stock goes up at this branch.', at: (p) => btn(modal(p), 'Confirm Receipt'),
      then: async (p) => { await p.waitForTimeout(900); await main(p).getByRole('button', { name: '✕' }).first().click(); } },
    { say: G.partial ? 'It is no longer waiting in “Ordered”. Tap “Partial”.' : 'It is no longer waiting in “Ordered”. Tap “Received”.', at: (p) => btn(main(p), G.partial ? 'Partial' : 'Received'), wait: 600 },
    { say: G.partial ? `${G.po} is “Partial”: the rest of the beef is still to come.` : `${G.po} is “Received”: all of it came.`, at: (p) => main(p).locator('div.cursor-pointer', { hasText: G.po }).first(), act: 'show', wait: 900 },
  ] }] };

  // 14. Send stock to another branch
  const X = F.send;
  L.transfer = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Transfers', 'Tap “Transfers”: stock moving between your branches.'),
    { say: 'Tap “+ New Transfer”.', at: (p) => btn(main(p), '+ New Transfer'), wait: 900 },
    { say: `From: ${F.b1}.`, at: (p) => modal(p).locator('select').nth(0), act: 'show', then: (p) => modal(p).locator('select').nth(0).selectOption({ label: F.b1 }) },
    { say: `To: ${F.b2}.`, at: (p) => modal(p).locator('select').nth(1), act: 'show', then: (p) => modal(p).locator('select').nth(1).selectOption({ label: F.b2 }) },
    { say: `Choose the item: ${X.item}.`, at: (p) => modal(p).locator('select').nth(2), act: 'show', then: (p) => modal(p).locator('select').nth(2).selectOption({ label: X.item }) },
    { say: `Type how many: ${X.qty}.`, at: (p) => modal(p).getByPlaceholder('0', { exact: true }), act: 'type', value: String(X.qty) },
    { say: 'Say why.', at: (p) => modal(p).getByPlaceholder('Reason for transfer…'), act: 'type', value: X.note },
    { say: 'Tap “Transfer Stock”.', at: (p) => btn(modal(p), 'Transfer Stock') },
    { say: 'The transfer is listed as “Pending”. Tap it to open it.', at: (p) => main(p).locator('div.cursor-pointer', { hasText: 'Pending' }).first(), wait: 1200 },
    { say: `When it leaves, tap “Mark in transit”. ${F.b2} then receives it.`, at: (p) => btn(main(p), 'Mark in transit') },
    { say: 'It is on its way: “In transit”.', at: (p) => main(p).locator('div.cursor-pointer', { hasText: X.note.split(' ')[0] }).first().or(main(p).locator('div.rounded-xl', { hasText: 'In transit' }).first()), act: 'show', wait: 1200 },
  ] }] };

  // 15. Receive a transfer
  const K = F.take;
  L['receive-transfer'] = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Transfers'),
    { say: `${K.trf} is on its way from ${F.b2} to ${F.b1}. Tap it.`, at: (p) => main(p).locator('div.cursor-pointer', { hasText: K.trf }).first(), wait: 900 },
    { say: 'It lists what was sent.', at: (p) => main(p).locator('div.rounded-xl', { hasText: K.trf }).first().locator('table'), act: 'show', wait: 600 },
    { say: 'When it arrives, tap “Mark received”.', at: (p) => btn(main(p), 'Mark received') },
    ...K.lines.map(([name, sent, got], i) => ({
      say: got === sent ? `Count what came. ${name}: all ${sent}. Type ${got}.` : `Count what came. ${name}: ${sent} were sent but ${got} arrived. Type ${got}.`,
      at: (p) => p.getByTestId('transfer-received-qty').nth(i), act: 'type', value: String(got) })),
    ...(K.note ? [{ say: 'Say what happened.', at: (p) => p.getByTestId('transfer-receipt-note'), act: 'type', value: K.note }] : []),
    { say: 'Tap “Confirm received”. The stock goes up here.', at: (p) => btn(modal(p), 'Confirm received') },
    { say: `${K.trf} is “Received”.`, at: (p) => main(p).locator('div.cursor-pointer', { hasText: K.trf }).first(), act: 'show', wait: 1200 },
  ] }] };

  // 16. Ask another branch (the branch manager)
  const A = F.ask;
  L.ask = { segments: [{ path: '/dashboard', scenario: { as: 'manager' }, steps: [
    ...openStock(F, 'Other branches', 'Tap “Other branches”.'),
    { say: `${A.item} is low here at ${F.b1}: ${A.here} left. Search for it.`, at: (p) => p.getByTestId('other-branches-q'), act: 'type', value: A.search, wait: 900 },
    { say: 'Tap “Search”.', at: (p) => p.getByTestId('other-branches-search') },
    { say: `${F.b2} has ${A.there}.`, at: (p) => p.getByTestId('other-branches-line').first(), act: 'show', wait: 900 },
    { say: `Tap “Request from ${F.b2}”.`, at: (p) => main(p).getByRole('button', { name: `Request from ${F.b2}` }).first() },
    { say: `Type how many you need: ${A.qty}.`, at: (p) => p.getByTestId('other-branches-request-qty'), act: 'type', value: String(A.qty) },
    { say: 'Add a note if it helps.', at: (p) => p.getByTestId('other-branches-request-form').getByPlaceholder('Note (optional)'), act: 'type', value: A.note },
    { say: 'Tap “Send request”.', at: (p) => btn(p.getByTestId('other-branches-request-form'), 'Send request') },
    { say: `${F.b2} sees it now.`, at: (p) => p.getByTestId('other-branches-msg'), act: 'show', wait: 900 },
    { say: 'It waits here until they answer. Cancel it if you no longer need it.', at: (p) => main(p).getByText('Asked by this branch').locator('xpath=ancestor::div[contains(@class,"space-y-2")][1]'), act: 'show' },
  ] }] };

  // 17. Answer a request (the branch manager)
  const Q = F.answer;
  L.answer = { segments: [{ path: '/dashboard', scenario: { as: 'manager' }, steps: [
    ...openStock(F, 'Other branches', 'Tap “Other branches”. What other branches ask of yours waits here.'),
    { say: `${F.b2} asks ${F.b1} for ${Q.qty} × ${Q.item}, with a note.`, at: (p) => p.getByTestId('request-rq-1'), act: 'show', wait: 900 },
    { say: 'Tap “Decline” to say no, with a reason. Here, we can help: tap “Accept and send”.', at: (p) => p.getByTestId('request-accept-rq-1') },
    { say: `It offers the ${Q.qty} asked. Change it to send fewer or more.`, at: (p) => p.getByTestId('request-accept-qty'), act: 'show' },
    { say: 'Tap “Accept and send”.', at: (p) => p.getByTestId('request-accept-send') },
    { say: `ZapTill made a transfer and sent it. ${F.b2} receives it under “Transfers”.`, at: (p) => p.getByTestId('other-branches-msg'), act: 'show', wait: 1200 },
    { say: 'The answered request moves to “Earlier”.', at: (p) => p.getByTestId('request-rq-1'), act: 'show' },
    { say: 'Your stock goes down when it is marked in transit. Open “Transfers” to follow it.', at: (p) => link(p, 'Transfers'), act: 'show' },
  ] }] };

  // 18. Count your stock
  const N = F.count;
  L.count = { segments: [{ path: '/dashboard', scenario: OWNER, setup: acceptDialogs, steps: [
    ...openStock(F, 'Stock Counts', 'Tap “Stock Counts”.'),
    { say: 'Owner’s choice: stop sales of an item while it is counted, or keep selling.', at: (p) => p.getByTestId('freeze-switch'), act: 'show', wait: 900 },
    { say: 'Tap “Start a count”. Counts are blind: whoever counts does not see what the system expects.', at: (p) => p.getByTestId('start-count') },
    { say: F.hotel ? 'Count the stocked products: the bar drinks.' : 'Count the stocked products on the shelf.', at: (p) => p.getByTestId('start-count-form').getByText('Stocked products (shelf items, drinks)'), act: 'show' },
    ...(N.cat ? [{ say: `Pick a category to count only that. Here, “${N.cat}”.`, at: (p) => btn(p.getByTestId('start-count-form'), N.cat) }] : []),
    ...(N.cat ? [] : [{ say: 'Add a note.', at: (p) => p.getByTestId('start-count-form').getByPlaceholder('Note (optional) — e.g. month-end count'), act: 'type', value: N.note }]),
    { say: 'Tap “Start counting”.', at: (p) => btn(p.getByTestId('start-count-form'), 'Start counting') },
    ...N.lines.map(([name, n]) => ({ say: `Count the shelf and type it. ${name}: ${n}.`, at: (p) => p.getByLabel(`Counted ${name}`), act: 'type', value: String(n), wait: 600 })),
    { say: 'Tap “Hand in for review”, and confirm.', at: (p) => p.getByTestId('submit-count') },
    { say: 'Now the differences show, with what they cost. Nothing changes stock until the count is posted.', at: (p) => p.getByTestId('count-summary'), act: 'show', wait: 1200 },
  ] }] };

  // 19. Review and post a count
  L['post-count'] = { segments: [{ path: '/dashboard', scenario: { ...OWNER, stock: 'count-review' }, setup: acceptDialogs, steps: [
    ...openStock(F, 'Stock Counts', 'Tap “Stock Counts”.'),
    { say: 'A count was handed in and waits for your review. Tap “Open”.', at: (p) => btn(p.getByTestId('stock-counts'), 'Open'), wait: 900 },
    { say: 'The cards add up the differences: what is short, what is over, and the net value.', at: (p) => p.getByTestId('count-summary'), act: 'show', wait: 900 },
    { say: 'Tick “Only differences” to see just those.', at: (p) => p.getByTestId('count-screen').getByText('Only differences') },
    { say: 'Each line: what was counted, what was expected, and the difference.', at: (p) => p.getByTestId('count-screen').locator('tbody tr').first(), act: 'show', wait: 600 },
    { say: 'If a figure looks wrong, tick it and tap “Count again”.', at: (p) => p.getByTestId('count-screen').locator('tbody tr').first().locator('input[type=checkbox]'), act: 'show' },
    { say: 'When it is right, tap “Post to stock”, and confirm.', at: (p) => p.getByTestId('post-count') },
    { say: 'Posted. Stock changed by the differences, and the count is kept.', at: (p) => p.getByTestId('count-screen').locator('h1').locator('..'), act: 'show', wait: 1200 },
  ] }] };

  // 20. Wastage
  const W = F.waste;
  L.wastage = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Wastage', 'Tap “Wastage”.'),
    { say: 'What was thrown away this period, at cost.', at: (p) => p.getByTestId('wastage-total'), act: 'show', wait: 900 },
    { say: 'Why, and which items cost the most.', at: (p) => p.getByTestId('wastage-total').locator('..'), act: 'show' },
    { say: 'Tap “Record wastage”.', at: (p) => p.getByTestId('record-wastage') },
    { say: `Find the item. Here, “${W.search}”.`, at: (p) => p.getByTestId('wastage-search'), act: 'type', value: W.search },
    { say: `Tap “${W.item}”.`, at: (p) => modal(p).locator('button', { hasText: W.item }).first() },
    { say: `How much: ${W.qty} ${W.unit}.`, at: (p) => modal(p).getByLabel(`Quantity of ${W.item}`), act: 'type', value: String(W.qty) },
    { say: `Why: “${W.reasonLabel}”.`, at: (p) => p.getByTestId('wastage-reason'), act: 'show', then: (p) => p.getByTestId('wastage-reason').selectOption(W.reason) },
    { say: 'A short note.', at: (p) => modal(p).getByLabel(/^Note/), act: 'type', value: W.note },
    { say: 'Tap “Record”. It leaves this branch’s stock now.', at: (p) => p.getByTestId('wastage-save') },
    { say: 'It is in the list, with who recorded it. Only the owner can undo it.', at: (p) => main(p).locator('tbody tr', { hasText: W.item }).first(), act: 'show', wait: 1200 },
  ] }] };

  // 21. Expiry: write off what has expired
  const E = F.expired;
  L.expiry = { segments: [{ path: '/dashboard', scenario: OWNER, setup: acceptDialogs, steps: [
    ...openStock(F, 'Expiry', 'Tap “Expiry”.'),
    { say: 'Batches that have expired but are still in stock.', at: (p) => p.getByTestId('expired-total'), act: 'show', wait: 900 },
    { say: 'And batches that expire soon. Sell those first.', at: (p) => p.getByTestId('expired-total').locator('xpath=following-sibling::div[1]'), act: 'show' },
    { say: 'Choose how far ahead to look.', at: (p) => p.getByTestId('expiry').locator('select').first(), act: 'show' },
    { say: `${E.item}, batch ${E.batch}, has expired. ${E.left} are left.`, at: (p) => row(p, E.batch), act: 'show' },
    { say: 'Tap “Write off”. Confirm how much: it offers all that is left.', at: (p) => p.getByTestId('expiry').locator('tr', { hasText: E.batch }).getByTestId('write-off') },
    { say: 'Written off. It is in the wastage log, as expired.', at: (p) => p.getByTestId('expiry').getByText(/^Written off as/), act: 'show', wait: 1200 },
    { say: `Batch ${E.batch} is off the expired list.`, at: (p) => p.getByTestId('expired-total'), act: 'show' },
  ] }] };

  // 22. Add a batch
  const Bt = F.batch;
  L.batch = { segments: [{ path: '/dashboard', scenario: OWNER, steps: [
    ...openStock(F, 'Expiry', 'Tap “Expiry”.'),
    { say: 'Deliveries record their batch when received. For stock already on the shelf, add it here.', at: (p) => p.getByTestId('add-batch'), wait: 900 },
    { say: `Find the item. Here, “${Bt.search}”.`, at: (p) => modal(p).getByPlaceholder('Find an item or ingredient…'), act: 'type', value: Bt.search },
    { say: `Tap “${Bt.item}”.`, at: (p) => modal(p).locator('button', { hasText: Bt.item }).first() },
    { say: `How much is in this batch: ${Bt.qty} ${Bt.unit}.`, at: (p) => modal(p).getByLabel(/^How much is in this batch/), act: 'type', value: String(Bt.qty) },
    { say: `Its expiry date: ${Bt.days} days from today.`, at: (p) => modal(p).getByLabel('Expiry date'), act: 'show', then: (p) => modal(p).getByLabel('Expiry date').fill(F.ahead(Bt.days)) },
    { say: 'The batch or lot number, from the pack.', at: (p) => modal(p).getByLabel(/^Batch \/ lot number/), act: 'type', value: Bt.no },
    { say: 'Tap “Add”.', at: (p) => btn(modal(p), 'Add') },
    ...(Bt.days > 7 ? [{ say: 'It expires in more than 7 days, so tick “Show every batch” to see it.', at: (p) => p.getByTestId('expiry').getByText('Show every batch'), wait: 900 }] : []),
    { say: Bt.days > 7 ? `Batch ${Bt.no} is listed with its expiry date. It moves up the list as the date gets close.` : `Batch ${Bt.no} is listed: it expires within 7 days, so sell it first.`, at: (p) => row(p, Bt.no), act: 'show', wait: 900 },
  ] }] };
  return L;
}

module.exports = function lesson(biz, id) {
  const F = facts(biz);
  const list = ORDER.filter(([, , only]) => !only || F.hotel).map(([slug, title], i) => ({ slug, title, n: i + 1, id: `stock-${i + 1}-${slug}` }));
  const at = list.findIndex((x) => x.id === id); if (at < 0) throw new Error(`no stock lesson ${id} for ${biz}`);
  const me = list[at]; const L = build(F)[me.slug];
  return { id: me.id, series: SERIES, n: me.n, title: me.title, ...(list[at + 1] ? { next: list[at + 1].title } : {}), segments: L.segments };
};
module.exports.ids = (biz) => ORDER.filter(([, , only]) => !only || biz === 'hotels').map(([slug], i) => `stock-${i + 1}-${slug}`);
