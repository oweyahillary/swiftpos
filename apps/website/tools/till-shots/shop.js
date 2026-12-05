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
    topProducts: [{ name: 'Maize Flour 2kg', qty: 38, revenue: 7030 }, { name: 'Milk 1L', qty: 52, revenue: 6240 }, { name: 'Cooking Oil 1L', qty: 14, revenue: 4760 },
      { name: 'Sugar 1kg', qty: 27, revenue: 4320 }, { name: 'White Bread 400g', qty: 61, revenue: 3965 }],
    spend: { supplies: 'Carrier bags', run: 'Wholesaler run', bulk: 'Cleaning supplies', repair: 'Fridge service' },
    offers: [{ id: 'of1', name: 'Weekend drinks -10%', kind: 'percent', value: 10, scope: 'category', active: true }, { id: 'of2', name: 'Bread + milk deal', kind: 'combo', value: 170, scope: 'items', active: true }],
    printers: [{ id: 'pr1', name: 'Receipt printer', kind: 'receipt' }],
  });
})();
