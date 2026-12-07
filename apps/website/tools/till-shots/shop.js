// "Kijani Basket" minimart, Kahawa West: a FICTIONAL demo business (src/assets/demo-brands) for the shop till shots.
// Departments as top tabs, barcoded products with their photos (image_url: public/demo-products, licensed stock, credits
// in src/data/photo-credits.json), two items sold by weight (A577), and the brand's colour and logo (branding:get).
// Loaded after mock.js with EXTRA=shop.js; it swaps mock.js's demo business (window.__DEMO) for the minimart.
(() => {
  const NAME = 'Kijani Basket', BRANCH = 'Kahawa West';
  const menus = [
    { id: 'm1', name: 'Groceries', sort_order: 1, active: true },
    { id: 'm2', name: 'Beverages', sort_order: 2, active: true },
    { id: 'm3', name: 'Household', sort_order: 3, active: true },
    { id: 'm4', name: 'Personal care', sort_order: 4, active: true },
  ];
  const cats = [
    { id: 'c1', name: 'Dairy and eggs', sort_order: 1, menu_id: 'm1' }, { id: 'c2', name: 'Bakery', sort_order: 2, menu_id: 'm1' },
    { id: 'c3', name: 'Butchery', sort_order: 3, menu_id: 'm1' }, { id: 'c4', name: 'Fresh produce', sort_order: 4, menu_id: 'm1' },
    { id: 'c5', name: 'Flour, rice and sugar', sort_order: 5, menu_id: 'm1' },
    { id: 'c6', name: 'Drinks', sort_order: 6, menu_id: 'm2' }, { id: 'c7', name: 'Snacks', sort_order: 7, menu_id: 'm2' },
    { id: 'c8', name: 'Soap', sort_order: 8, menu_id: 'm4' },
  ];
  let n = 0;
  const P = (name, price, cat, img, extra) => Object.assign({ id: 'sp' + (++n), name, price, base_price: price, selling_price: price, category_id: cat, status: 'active',
    description: null, track_stock: true, vat_rate: 16, sort_order: n, barcode: String(6161100000000 + n), image_url: `/demo-products/${img}.webp` }, extra || {});
  const W = { sold_by: 'weight', unit_label: 'kg', barcode: null };
  const products = [
    P('Fresh Milk 500ml', 65, 'c1', 'fresh-milk'), P('Milk 1L', 120, 'c1', 'milk-1l'), P('Eggs (tray of 30)', 450, 'c1', 'eggs'),
    P('White Bread 400g', 65, 'c2', 'white-bread'), P('Brown Bread 600g', 90, 'c2', 'brown-bread'),
    P('Beef (per kg)', 650, 'c3', 'beef', W), P('Tomatoes (per kg)', 120, 'c4', 'tomatoes', W), P('Sukuma Wiki (bunch)', 20, 'c4', 'sukuma-wiki'),
    P('Maize Flour 2kg', 185, 'c5', 'maize-flour'), P('Rice 1kg', 220, 'c5', 'rice'), P('Sugar 1kg', 160, 'c5', 'sugar'), P('Cooking Oil 1L', 340, 'c5', 'cooking-oil'),
    P('Soda 500ml', 80, 'c6', 'soda'), P('Water 1L', 70, 'c6', 'water'), P('Mango Juice 1L', 180, 'c6', 'juice'), P('Crisps 100g', 120, 'c7', 'crisps'),
    P('Bar Soap 800g', 210, 'c8', 'bar-soap'),
  ];
  // The business everywhere on screen (mock.js reads window.__DEMO when each screen asks): the POS, the history, the
  // reports, the Overview and the Products screen all show Kijani Basket, its people, its two counters and its products.
  Object.assign(window.__DEMO, {
    business: NAME, type: 'minimart', branch: BRANCH, code: 'KW',
    cashier: 'Kevin', cashier2: 'Mercy', manager: 'Njeri', tills: ['Counter 1', 'Counter 2'], joiner: 'Counter 3',
    branding: { themeId: 'teal', accentHex: '#1F7A3E', logoPng: '/demo-brands/kijani-basket-mark.png', logoReceipt: null, receiptLogoEnabled: true },
    products, cats, menus, variantGroups: {}, modifierGroups: {}, notePicks: [],
    sales: [['retail', 1285], ['retail', 450], ['retail', 2310], ['retail', 820], ['retail', 185]],
    // What is inside each of those sales (order:detail): [item, qty, unit price]; each adds up to the sale.
    orderLines: [
      [['Maize Flour 2kg', 1, 185], ['Cooking Oil 1L', 1, 340], ['Rice 1kg', 1, 220], ['Sugar 1kg', 1, 160], ['Milk 1L', 2, 120], ['Crisps 100g', 1, 120], ['Sukuma Wiki (bunch)', 1, 20]],
      [['Eggs (tray of 30)', 1, 450]],
      [['Eggs (tray of 30)', 1, 450], ['Cooking Oil 1L', 2, 340], ['Maize Flour 2kg', 2, 185], ['Rice 1kg', 2, 220], ['Bar Soap 800g', 1, 210], ['Sugar 1kg', 1, 160]],
      [['Bar Soap 800g', 1, 210], ['Cooking Oil 1L', 1, 340], ['Sugar 1kg', 1, 160], ['Brown Bread 600g', 1, 90], ['Sukuma Wiki (bunch)', 1, 20]],
      [['Maize Flour 2kg', 1, 185]],
    ],
    tables: false,
    // Stock levels (Manager › Stock): [item, on hand, low-stock line].
    stock: [['Fresh Milk 500ml', 4, 12], ['Cooking Oil 1L', 3, 6], ['White Bread 400g', 9, 10], ['Eggs (tray of 30)', 6, 4], ['Milk 1L', 22, 12],
      ['Maize Flour 2kg', 48, 15], ['Sugar 1kg', 31, 10], ['Rice 1kg', 27, 10], ['Soda 500ml', 60, 24], ['Water 1L', 40, 12], ['Mango Juice 1L', 14, 6],
      ['Crisps 100g', 35, 10], ['Bar Soap 800g', 18, 6], ['Brown Bread 600g', 12, 6], ['Sukuma Wiki (bunch)', 25, 10]],
    otherBranch: { id: 'br-2', name: 'Thika Road' },
    credit: [['Grace Day Care', 3450, 80, 1], ['Kahawa Barracks Mess', 6200, 190, 2]],
    // Transfers: [number, in/out, status, minutes ago, [[item, qty]], note].
    transfers: [['TR-0039', 'in', 'in_transit', 50, [['Cooking Oil 1L', 12], ['Fresh Milk 500ml', 24]], 'Top-up for the weekend']],
    // Manager › Menu › Offers.
    offerRows: [
      { id: 'of1', name: 'Weekend drinks', kind: 'percent_off', value: 10, applies_to: 'categories', category_ids: ['c6'], days: [0, 6] },
      { id: 'of2', name: 'Bread + milk', kind: 'meal', value: 170,
        meal_items: [{ label: 'Bread', product_ids: ['sp4'], category_ids: [], qty: 1 }, { label: 'Milk', product_ids: ['sp2'], category_ids: [], qty: 1 }] },
    ],
    // The day's item mix: adds up to the day's sales (56,600).
    topProducts: [{ name: 'Eggs (tray of 30)', qty: 22, revenue: 9900 }, { name: 'Rice 1kg', qty: 36, revenue: 7920 }, { name: 'Maize Flour 2kg', qty: 38, revenue: 7030 },
      { name: 'Milk 1L', qty: 52, revenue: 6240 }, { name: 'Cooking Oil 1L', qty: 14, revenue: 4760 }, { name: 'Sugar 1kg', qty: 27, revenue: 4320 },
      { name: 'White Bread 400g', qty: 61, revenue: 3965 }, { name: 'Brown Bread 600g', qty: 40, revenue: 3600 }, { name: 'Soda 500ml', qty: 45, revenue: 3600 },
      { name: 'Bar Soap 800g', qty: 12, revenue: 2520 }, { name: 'Water 1L', qty: 20, revenue: 1400 }, { name: 'Fresh Milk 500ml', qty: 13, revenue: 845 }, { name: 'Sukuma Wiki (bunch)', qty: 25, revenue: 500 }],
    spend: { supplies: 'Carrier bags', run: 'Wholesaler run', bulk: 'Cleaning supplies', repair: 'Fridge service' },
    offers: [{ id: 'of1', name: 'Weekend drinks -10%', kind: 'percent', value: 10, scope: 'category', active: true }, { id: 'of2', name: 'Bread + milk deal', kind: 'combo', value: 170, scope: 'items', active: true }],
    printers: [{ id: 'pr1', name: 'Receipt printer', kind: 'receipt' }],
    stations: [{ id: 'st1', name: 'POS receipt', kind: 'receipt', sort_order: 0, active: true, category_ids: [] }],
    stationPrinters: [['st1', 'Receipt printer']],
  });
})();
