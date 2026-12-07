// Sample data for the till's screens, answered in place of Electron's main process. Scenario state lives on window.__S
// (set by the harness before load): { role: 'cashier'|'manager', shiftOpen, shiftClosedAwaiting, dayClosed }.
(() => {
  const S = Object.assign({ role: 'cashier', shiftOpen: false, awaiting: false, dayClosed: false }, window.__SCENARIO || {});
  window.__S = S;
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const BR = 'br-1', BIZ = 'biz-1';
  // Who is signed in: the demo business's cashier, or its manager (DEMO below, read when asked).
  const me = () => (S.role === 'manager'
    ? { staff: { id: 'u-manager', name: DEMO.manager }, role: 'manager', permissions: { '*': true }, branchId: BR, branchName: DEMO.branch }
    : { staff: { id: 'u-cashier', name: DEMO.cashier }, role: 'cashier', permissions: { 'pos.sell': true, 'customers.view': true, 'customers.edit': true }, branchId: BR, branchName: DEMO.branch });
  const cats = [{ id: 'c1', name: 'Grill', sort_order: 1 }, { id: 'c2', name: 'Mains', sort_order: 2 }, { id: 'c3', name: 'Sides', sort_order: 3 }, { id: 'c4', name: 'Drinks', sort_order: 4 }, { id: 'c5', name: 'Breakfast', sort_order: 5 }];
  // 2026-10-23: each dish carries its photo (the product's image_url, as the till shows it), from the website's licensed
  // stock tiles (public/demo-products, credits in src/data/photo-credits.json), served by serve.cjs.
  const IMG = { 'Nyama Choma 1kg': 'nyama-choma', 'Nyama Choma 500g': 'nyama-choma-500', 'Chicken Wings': 'chicken-wings', 'Quarter Chicken': 'quarter-chicken',
    'Half Chicken': 'half-chicken', 'Mbuzi Ribs': 'mbuzi-ribs', 'Samosa (2)': 'samosa', 'Mishkaki': 'mishkaki', 'Tilapia Whole': 'tilapia', 'Pilau': 'pilau',
    'Chicken Burger': 'chicken-burger', 'Beef Burger': 'beef-burger', 'Chips Masala': 'chips-masala', 'Kachumbari': 'kachumbari', 'Ugali': 'ugali',
    'Chapati': 'chapati', 'Passion Juice': 'passion-fruit', 'Soda 500ml': 'soda', 'Masala Tea': 'masala-tea', 'Water 500ml': 'water' };
  const P = (id, name, price, cat, desc) => ({ id, name, price, base_price: price, selling_price: price, category_id: cat, status: 'active', description: desc ?? null, categories: { name: 'menu' }, track_stock: false, vat_rate: 16, sort_order: 0,
    image_url: IMG[name] ? `/demo-products/${IMG[name]}.webp` : null });
  const products = [
    P('p1', 'Nyama Choma 1kg', 1450, 'c1'), P('p2', 'Nyama Choma 500g', 800, 'c1'), P('p3', 'Chicken Wings', 650, 'c1'), P('p4', 'Quarter Chicken', 650, 'c1'),
    P('p5', 'Half Chicken', 1150, 'c1'), P('p6', 'Mbuzi Ribs', 950, 'c1'), P('p7', 'Samosa (2)', 120, 'c1'), P('p8', 'Mishkaki', 300, 'c1'),
    P('p9', 'Tilapia Whole', 1500, 'c2'), P('p10', 'Pilau', 550, 'c2'), Object.assign(P('p11', 'Chicken Burger', 650, 'c2'), { has_variants: true }), P('p12', 'Beef Burger', 750, 'c2'),
    Object.assign(P('p13', 'Chips Masala', 300, 'c3'), { has_variants: true }), P('p14', 'Kachumbari', 150, 'c3'), P('p15', 'Ugali', 100, 'c3'), P('p16', 'Chapati', 50, 'c3'),
    P('p17', 'Passion Juice', 250, 'c4'), P('p18', 'Soda 500ml', 100, 'c4'), P('p19', 'Masala Tea', 120, 'c4'), P('p20', 'Water 500ml', 80, 'c4'),
  ];
  // What the Menu screen shows under an item: a free choice (the burger's spice), a priced upgrade ladder (the chips'
  // size) and extras (the wings' dips).
  const vo = (id, name, price_adjustment, sort_order) => ({ id, name, price_adjustment, sort_order });
  const variantGroups = {
    p11: [{ id: 'vg1', name: 'Spice', required: true, kind: 'choice', variant_options: [vo('vo1', 'Normal', 0, 0), vo('vo2', 'Spicy', 0, 1)] }],
    p13: [{ id: 'vg2', name: 'Size', required: true, kind: 'upgrade', variant_options: [vo('vo3', 'Regular', 0, 0), vo('vo4', 'Large', 100, 1)] }],
  };
  const modifierGroups = { p3: [{ id: 'mg1', name: 'Dips', min_select: 0, options: [{ id: 'mo1', name: 'Garlic', price: 50 }, { id: 'mo2', name: 'Peri-peri', price: 50 }], modifier_options: [{ id: 'mo1', name: 'Garlic', price: 50 }, { id: 'mo2', name: 'Peri-peri', price: 50 }] }] };
  products.find((p) => p.id === 'p3').has_modifiers = true;
  // THE DEMO BUSINESS: everything on screen that names the business, its people, its POS and what it sells. The handlers
  // read it when they are called, so a business-type extra (shop.js, petrol.js) swaps it with Object.assign(window.__DEMO,
  // {...}) and every screen — the POS, the history, the reports, the Menu — shows that business. Default: Mama Lishe Grill.
  const DEMO = window.__DEMO = {
    business: 'Mama Lishe Grill', type: 'restaurant', branch: 'Ngong Road', code: 'NG',
    cashier: 'Wanjiru', cashier2: 'Otieno', manager: 'Achieng', tills: ['Counter', 'Bar'], joiner: 'Terrace',
    branding: { themeId: 'teal', accentHex: '#E4572E', logoPng: '/demo-brands/mama-lishe-grill-mark.png', logoReceipt: null, receiptLogoEnabled: true },
    products, cats, menus: undefined, variantGroups, modifierGroups,
    notePicks: ['No onions', 'Extra hot', 'Well done'],
    // The five sales in the history (newest first): what kind of sale, and its total.
    sales: [['dine_in', 1800], ['takeaway', 650], ['dine_in', 2450], ['delivery', 1150], ['takeaway', 350]],
    // What is inside each of those five sales (order:detail): [item, qty, unit price, its choices, note]; each adds up to the sale.
    orderLines: [
      [['Nyama Choma 1kg', 1, 1450, [], 'Well done'], ['Kachumbari', 1, 150], ['Ugali', 1, 100], ['Chapati', 2, 50]],
      [['Chicken Burger', 1, 650, ['Spice: Spicy']]],
      [['Tilapia Whole', 1, 1500], ['Ugali', 1, 100], ['Kachumbari', 1, 150], ['Passion Juice', 2, 250], ['Soda 500ml', 2, 100]],
      [['Half Chicken', 1, 1150]],
      [['Chips Masala', 1, 300, ['Size: Regular']], ['Chapati', 1, 50]],
    ],
    tables: true,   // a restaurant: its table map (TablesView), and the open tabs on it when a scenario asks (tabs)
    // Stock levels (Manager › Stock, manager:stockLevels): a restaurant here tracks no stock, so none.
    stock: [],
    // Another branch of the business (transfers, Other branches).
    otherBranch: { id: 'br-2', name: 'Westlands' },
    // Sales on account waiting for a manager (Sales › Credit sales): [customer, amount, minutes ago, cashier 1 or 2].
    credit: [['Acme Offices', 4850, 95, 1], ['Riverside Apartments', 2300, 210, 2]],
    transfers: [],
    topProducts: [{ name: 'Nyama Choma 1kg', qty: 11, revenue: 15950 }, { name: 'Chicken Wings', qty: 14, revenue: 9100 }, { name: 'Chips Masala', qty: 24, revenue: 7200 }, { name: 'Tilapia Whole', qty: 4, revenue: 6000 }, { name: 'Passion Juice', qty: 22, revenue: 5500 },
      { name: 'Ugali', qty: 40, revenue: 4000 }, { name: 'Chapati', qty: 61, revenue: 3050 }, { name: 'Kachumbari', qty: 16, revenue: 2400 }, { name: 'Soda 500ml', qty: 22, revenue: 2200 }, { name: 'Masala Tea', qty: 10, revenue: 1200 }],
    spend: { supplies: 'Charcoal & gas', run: 'Market run', bulk: 'Cooking oil (20L)', repair: 'Fridge service' },
    offers: [{ id: 'of1', name: 'Happy Hour -20%', kind: 'percent', value: 20, scope: 'category', active: true }, { id: 'of2', name: 'Lunch Combo', kind: 'combo', value: 650, scope: 'items', active: true }],
    // The offers as Manager › Menu › Offers reads them from the cloud (shared Offer, core/offers.ts).
    offerRows: [
      { id: 'of1', name: 'Happy Hour drinks', kind: 'percent_off', value: 20, applies_to: 'categories', category_ids: ['c4'], days: [1, 2, 3, 4, 5], start_time: '17:00', end_time: '19:00' },
      { id: 'of2', name: 'Burger lunch deal', kind: 'meal', value: 950, start_time: '12:00', end_time: '15:00',
        meal_items: [{ label: 'Burger', product_ids: ['p11', 'p12'], category_ids: [], qty: 1 }, { label: 'Chips', product_ids: ['p13'], category_ids: [], qty: 1 }, { label: 'Soda', product_ids: ['p18'], category_ids: [], qty: 1 }] },
    ],
    printers: [{ id: 'pr1', name: 'Kitchen printer', kind: 'kitchen' }, { id: 'pr2', name: 'Receipt printer', kind: 'receipt' }],
    // Print stations (Settings › Printing › Stations), and the printer each one uses on this POS: [station id, printer name].
    stations: [{ id: 'st1', name: 'Kitchen', kind: 'kitchen', sort_order: 0, active: true, category_ids: ['c1', 'c2', 'c3', 'c5'] },
      { id: 'st2', name: 'Packing', kind: 'dispatch', sort_order: 1, active: true, category_ids: ['c1', 'c2', 'c3', 'c4', 'c5'] },
      { id: 'st3', name: 'POS receipt', kind: 'receipt', sort_order: 2, active: true, category_ids: [] }],
    stationPrinters: [['st1', 'Kitchen printer'], ['st2', 'Receipt printer'], ['st3', 'Receipt printer']],
  };
  // This POS's printer choices (renderer hooks/usePrinterSettings, kept in localStorage), once every extra has set DEMO.
  setTimeout(() => { try { if (!localStorage.getItem('swiftpos_printer_settings')) localStorage.setItem('swiftpos_printer_settings', JSON.stringify({
    receiptPrinterName: 'Receipt printer', kitchenPrinterName: DEMO.type === 'restaurant' ? 'Kitchen printer' : '', stationPrinters: Object.fromEntries(DEMO.stationPrinters || []) })); } catch { /* none */ } }, 0);
  const shift = () => ({ id: 'sh-1', business_id: BIZ, branch_id: BR, cashier_id: 'u-cashier', cashier_name: DEMO.cashier, opened_by_name: DEMO.cashier,
    opened_at: iso(420), closed_at: S.awaiting ? iso(5) : null, status: S.awaiting ? 'closed' : 'open', opening_float: 2000, closing_float: S.awaiting ? 14350 : null,
    expected_cash: 14350, cash_variance: S.awaiting ? 0 : null, awaiting_confirmation: S.awaiting ? 1 : 0, device_id: 'dev-1' });
  const pay = (m, a) => ({ method: m, amount: a });
  // The history's sales, built from DEMO the first time a screen asks (after any extra has swapped the business); a void
  // or refund changes them in place.
  let builtOrders = null;
  const orders = () => builtOrders || (builtOrders = DEMO.sales.map(([type, total], i) => {
    const second = i === 2 || i === 3, n = 142 - i;
    const payments = i === 2 ? [pay('cash', total - 1000), pay('mpesa', 1000)] : [pay(type === 'delivery' ? 'glovo' : i === 0 ? 'mpesa' : 'cash', total)];
    return { id: 'o' + (i + 1), order_number: `${DEMO.code}-0${n}`, order_type: type, ...(type === 'delivery' ? { delivery_person: 'Glovo' } : {}), status: i === 4 ? 'voided' : 'completed',
      total, created_at: iso([6, 14, 48, 95, 130][i]), cashier_id: second ? 'u-cashier2' : 'u-cashier', cashier_name: second ? DEMO.cashier2 : DEMO.cashier, payments, sync_status: 'synced' };
  }));
  const F = {
    'config:isConfigured': () => true,
    'config:get': () => ({ web_pos_enabled: true, deploy_mode: 'cloud', server_url: 'https://api.example.com', branch_id: BR, business_type: DEMO.type, device_name: DEMO.tills[0], device_id: 'dev-1', device_role: 'till', node_url: null, node_secret: null, terminal_code: `${DEMO.code}-T1`, vat_rate: 16, ctl_rate: 0, max_discount_pct: 20, receipt_header: null, receipt_footer: null, configured: true }),
    'config:identity': () => ({ deviceId: 'dev-1', terminalCode: `${DEMO.code}-T1`, deviceName: DEMO.tills[0] }),
    'auth:getSession': () => ({ till: { device_id: 'dev-1' }, business: { id: BIZ, name: DEMO.business, currency: 'KES', type: DEMO.type }, business_id: BIZ, business_name: DEMO.business, currency: 'KES' }),
    'auth:listBranches': () => [{ id: BR, name: DEMO.branch, desktop_licensed: true }],
    'auth:verifyPin': () => me(),
    'auth:clearStaffSession': () => true,
    // The demo business's own branding (a FICTIONAL demo brand, src/assets/demo-brands): its colour on the till, its logo.
    'branding:get': () => DEMO.branding,
    'tech:checkReveal': () => false,
    'idle:setSurface': () => true,
    'node:joinRequests': () => [],
    'auth:getStaffSession': () => me(),
    'pos:notePicks': () => DEMO.notePicks,
    'pos:features': () => ({}),
    'pos:stockCountFreeze': () => ({ ref: null, productIds: [] }),
    'pos:init': () => ({ products: DEMO.products, categories: DEMO.cats, menus: DEMO.menus, branchId: BR, branchName: DEMO.branch, vatRate: 16, ctlRate: 0, maxDiscountPct: 20, comboItems: {}, kitchenCategories: [], receiptHeader: '', receiptFooter: '' }),
    'pos:paymentMethods': () => [],
    'orders:nextBillNumber': () => `${DEMO.code}-1042`,
    'pos:offers': () => ({ offers: [], branchId: BR }),
    'pos:paymentMethodsEnabled': () => ({ enabled: ['cash', 'mpesa', 'card'] }),
    'pos:getTables': () => [1,2,3,4,5,6,7,8].map((n) => ({ id: 't' + n, name: 'T' + n, capacity: 4, sort_order: n, status: n === 2 || n === 5 ? 'occupied' : 'free' })),
    'device:identity': () => ({ deviceId: 'dev-1', terminalCode: `${DEMO.code}-T1`, deviceName: DEMO.tills[0] }),
    'sync:trigger': () => ({ pulled: false, pushed: 0, errors: [] }),
    'sync:status': () => ({ online: true, pendingCount: 0, failedCount: 0, lastSyncedAt: iso(1) }),
    'kitchen:open': () => ({ all: [], shift: [] }),
    'shift:stale': () => null,
    'day:gate': () => (S.shiftOpen || S.role === 'manager' ? { canTrade: true } : { canTrade: false, needsShift: true }),
    'day:current': () => ({ id: 'day-1', business_date: new Date(now).toISOString().slice(0, 10), status: S.dayClosed ? 'closed' : 'open' }),
    'update:getStatus': () => ({ state: 'idle', version: null, percent: null }),
    'shift:canConfirm': () => S.role === 'manager',
    // A void cancels the sale, a refund gives the money back: the order's status changes, as the history then shows it.
    'order:void': ({ orderId } = {}) => { const o = orders().find((x) => x.id === orderId); if (o) o.status = 'voided'; return { ok: true }; },
    'order:refund': ({ orderId } = {}) => { const o = orders().find((x) => x.id === orderId); if (o) o.status = 'refunded'; return { ok: true }; },
    // As main/ipc/shifts.ts returns it: each method's cashier figure, the manager's count, the expected, and any reason.
    'shift:confirm': ({ counts = {}, reasons = {} } = {}) => {
      S.confirmed = true; S.awaiting = false;
      const declared = { cash: 14350, mpesa: 18400, card: 4200 };
      const lines = Object.keys(declared).map((m) => ({ method: m, declared: declared[m], confirmed: Number(counts[m] ?? 0), expected: declared[m],
        mismatch: Number(counts[m] ?? 0) !== declared[m], reason: (reasons || {})[m] || null }));
      return { self: false, confirmed_by_name: DEMO.manager, confirmed_at: iso(0), lines };
    },
    'escpos:printShiftReport': () => ({ ok: true }),
    'manager:branchDay': () => branchDay(),
    'manager:topProducts': () => branchDay().topProducts,
    'shift:confirmView': () => ({ showCashier: true, declared: { cash: 14350, mpesa: 18400, card: 4200, glovo: 0 } }),
    'shift:remoteConfirmView': () => ({ showCashier: true, declared: { cash: 14350, mpesa: 18400, card: 4200, glovo: 0 } }),
    'shift:zreport': () => zreport(),
    'day:summary': () => ({ day: { id: 'day-1', business_date: new Date(now).toISOString().slice(0, 10) }, shifts: 1, unreconciledShifts: 0, expectedCash: 14350, countedCash: 14350, variance: 0 }),
    'day:isManager': () => S.role === 'manager',
    'day:conflicts': () => [],
    'shift:awaiting': () => [],
    'day:close': () => { S.dayClosed = true; return { ok: true, summary: { day: { id: 'day-1', business_date: new Date(now).toISOString().slice(0, 10) }, shifts: 1, unreconciledShifts: 0, expectedCash: 14350, countedCash: 14350, variance: 0 } }; },
    'pos:history': () => ({ scope: { staffId: me().staff.id, manager: S.role === 'manager', ownOnly: false, canReprint: S.role === 'manager', methods: [], showTotal: true }, orders: orders() }),
    'pos:reversalRules': () => ({ voidWindowMinutes: 30, offlineRefundMethods: ['cash'], offlineReverseWebSales: false, freeDeliveryAllowed: false, freeDeliveryOver: null }),
    'shift:close': () => { S.awaiting = true; S.shiftOpen = false; return zreport(); },
    'shift:closeRights': () => ({ allowed: true, ownerName: null }),
    'shift:current': () => (S.shiftOpen || S.awaiting ? zreport() : null),
    // v1.0.20 "Open your drawer" flow: Start selling -> shift:open(amount). Open the shift and hand back the record.
    'shift:open': (amount) => { S.shiftOpen = true; const sh = { ...shift(), opening_float: Number(amount) || 2000, status: 'open', closed_at: null, awaiting_confirmation: 0 }; return { ok: true, shift: sh, ...sh }; },
    // Manager desktop app pages (Sales, Menu, Stock, Settings, Expenses): demo data so each page renders.
    'manage:changeStates': () => [],
    'branchStock:requests': () => [],
    'manager:branchOrders': () => orders().map((o) => ({ ...o, branch_id: BR, branch_name: DEMO.branch, items: [], item_count: 3, till_label: o.cashier_id === 'u-cashier' ? DEMO.tills[0] : DEMO.tills[1] })),
    'manage:listProducts': () => DEMO.products,
    'manage:listCategories': () => DEMO.cats,
    'manage:listCombos': () => [],
    'manage:cachedMenu': () => ({ products: DEMO.products, categories: DEMO.cats, combos: [], updatedAt: iso(30) }),
    'wastage:items': () => ({ source: 'cloud', items: DEMO.products.map((p) => { const st = (DEMO.stock || []).find((r) => r[0] === p.name);
      return { kind: 'product', id: p.id, name: p.name, unit: p.sold_by === 'weight' ? 'kg' : null, by_piece: false, stocked: !!st, held: st ? st[1] : null, cost: null }; }) }),
    'batches:expiring': () => ({ online: true, batches: [] }),
    'wastage:state': () => ({ pending: [], refused: [] }),
    'manage:getCashierHistoryMethods': () => ['cash', 'mpesa', 'card'],
    'manage:getMpesa': () => ({ mode: 'buygoods', tillNumber: '123456', storeNumber: null, enabled: true, perBranch: false }),
    'manage:listPaymentMethods': () => [{ code: 'cash', name: 'Cash', enabled: true, system: true }, { code: 'mpesa', name: 'M-Pesa', enabled: true, system: true }, { code: 'card', name: 'Card', enabled: true, system: true }, { code: 'glovo', name: 'Glovo', enabled: true, system: false }],
    'manage:getContinuousOperation': () => ({ enabled: false }),
    // The Menu screen (MenuWorkbench, ChoicesEditor, ImportTab): each item's choices / upgrades and extras, and the edits
    // it makes, kept in this page's data so the list, the item and the import show what was just saved.
    'manage:listVariantGroups': (pid) => JSON.parse(JSON.stringify(DEMO.variantGroups[pid] || [])),
    'manage:listModifierGroups': (pid) => JSON.parse(JSON.stringify(DEMO.modifierGroups[pid] || [])),
    'manage:updateProduct': ({ id, patch = {} } = {}) => { const p = DEMO.products.find((x) => x.id === id); if (!p) throw new Error('No such item.');
      Object.assign(p, patch); if ('base_price' in patch) p.price = p.selling_price = Number(patch.base_price); return { ...p }; },
    'manage:updateVariantGroup': ({ id, patch = {} } = {}) => { for (const gs of Object.values(DEMO.variantGroups)) for (const g of gs) if (g.id === id) {
      Object.assign(g, patch); if (patch.kind === 'choice') g.variant_options.forEach((o) => { o.price_adjustment = 0; }); } return { ok: true }; },
    'manage:updateVariantOption': ({ id, patch = {} } = {}) => { for (const gs of Object.values(DEMO.variantGroups)) for (const g of gs) for (const o of g.variant_options) if (o.id === id) Object.assign(o, patch); return { ok: true }; },
    'manage:createCategory': ({ name, is_kitchen } = {}) => { const c = { id: 'c' + (DEMO.cats.length + 1), name, is_kitchen: !!is_kitchen, sort_order: DEMO.cats.length + 1 }; DEMO.cats.push(c); return c; },
    'manage:updateCategory': ({ id, patch = {} } = {}) => { Object.assign(DEMO.cats.find((c) => c.id === id) || {}, patch); return { ok: true }; },
    'manage:bulkProducts': (rows = []) => {
      let created = 0, updated = 0;
      for (const r of rows) {
        const cat = DEMO.cats.find((c) => c.name.toLowerCase() === String(r.category_name || '').toLowerCase());
        const have = DEMO.products.find((p) => p.name.toLowerCase() === String(r.name).trim().toLowerCase());
        if (have) { Object.assign(have, { base_price: Number(r.base_price), price: Number(r.base_price), selling_price: Number(r.base_price) }, cat ? { category_id: cat.id } : {}, r.description ? { description: r.description } : {}); updated++; }
        else { DEMO.products.push(P('p' + (DEMO.products.length + 1), String(r.name).trim(), Number(r.base_price), cat ? cat.id : null, r.description || null)); created++; }
      }
      return { created, updated, errors: [] };
    },
    // Sales reports (Shift report, Monthly pack, Credit sales)
    'manager:branchShifts': () => shiftRows(),
    'shift:history': () => shiftRows(),
    'monthly:get': (month) => {
      const m = (typeof month === 'string' && /^\d{4}-\d{2}/.test(month)) ? month.slice(0, 7) : new Date(now).toISOString().slice(0, 7);   // 'YYYY-MM'
      const monthName = new Date(m + '-01').toLocaleString('en-KE', { month: 'long', year: 'numeric' });
      const daySales = [38400, 41200, 36800, 44100, 52300, 61800, 58200, 33900, 39500, 42700, 47600, 55400, 63200, 60100, 35800, 41900, 44300, 49100, 57800, 66200, 62400, 37100, 43600, 45900, 51200, 59700, 68300, 64100, 39800, 46200];
      const methods = ['cash', 'mpesa', 'card'];
      // The month so far, up to yesterday: today is still trading (its shifts not confirmed), and days to come have no sales.
      const today = new Date(now), thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
      const lastDay = m === thisMonth ? today.getDate() - 1 : m > thisMonth ? 0 : new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
      const rows = daySales.slice(0, lastDay).map((s, i) => {
        const cash = Math.round(s * 0.33), mpesa = Math.round(s * 0.55), card = s - cash - mpesa;
        const expected = cash + 2000, counted = expected - (i % 7 === 3 ? 350 : 0);
        return { day: `${m}-${String(i + 1).padStart(2, '0')}`, byMethod: { cash, mpesa, card }, total: s, expected, counted, variance: counted - expected, cashiers: [i % 2 ? DEMO.cashier2 : DEMO.cashier], remarks: i % 7 === 3 ? ['Short KES 350'] : [] };
      });
      const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
      const byMethod = { cash: sum((r) => r.byMethod.cash), mpesa: sum((r) => r.byMethod.mpesa), card: sum((r) => r.byMethod.card) };
      const expected = sum((r) => r.expected), counted = sum((r) => r.counted);
      const expenses = (() => {
          const days = [
            { day: `${m}-03`, lines: [{ type: 'Supplies', description: DEMO.spend.supplies, amount: 3200, method: 'cash', by: DEMO.manager }], total: 3200 },
            { day: `${m}-12`, lines: [{ type: 'Transport', description: DEMO.spend.run, amount: 800, method: 'cash', by: DEMO.cashier }, { type: 'Supplies', description: DEMO.spend.bulk, amount: 1500, method: 'mpesa', by: DEMO.manager }], total: 2300 },
            { day: `${m}-21`, lines: [{ type: 'Repairs', description: DEMO.spend.repair, amount: 4500, method: 'mpesa', by: DEMO.manager }], total: 4500 },
          ].filter((d) => +d.day.slice(8) <= lastDay);
          const lines = days.flatMap((d) => d.lines), add = (k) => [...new Set(lines.map((l) => l[k]))].map((v) => ({ v, amount: lines.filter((l) => l[k] === v).reduce((a, l) => a + l.amount, 0) }));
          return { days, byType: add('type').map(({ v, amount }) => ({ type: v, amount })), byMethod: add('method').map(({ v, amount }) => ({ method: v, amount })), total: lines.reduce((a, l) => a + l.amount, 0) };
      })();
      const books = methods.map((mm) => {
        const label = mm === 'cash' ? 'Cash' : mm === 'mpesa' ? 'M-Pesa' : 'Card';
        let bal = 0;
        // The month's expenses paid this way come out of its book on their day.
        const out = (day) => expenses.days.filter((d) => d.day === day).flatMap((d) => d.lines).filter((l) => l.method === mm).reduce((a, l) => a + l.amount, 0);
        const brows = rows.map((r) => { const sales = r.byMethod[mm], spent = out(r.day); bal += sales - spent; return { day: r.day, sales, otherIn: 0, expenses: spent, paidOut: 0, drawings: 0, deposits: 0, charges: 0, balance: bal }; });
        return { method: mm, label, opening: 0, rows: brows, totals: { sales: byMethod[mm], otherIn: 0, expenses: brows.reduce((a, r) => a + r.expenses, 0), paidOut: 0, drawings: 0, deposits: 0, charges: 0 }, closing: bal };
      });
      const pack = {
        title: `Monthly pack — ${monthName}`, methods,
        summary: { rows, byMethod, total: sum((r) => r.total), expected, counted, variance: counted - expected },
        expenses,
        books,
      };
      return { ok: true, data: pack };
    },
    'monthly:movements': () => ({ ok: true, data: [] }),
    'credit:awaiting': () => [],
    'branchClose:overview': () => ({ branchName: DEMO.branch, businessDate: new Date(now).toISOString().slice(0, 10), shifts: shiftRows(), unreconciledShifts: 0, expectedCash: 24500, countedCash: 24500, variance: 0, byMethod: [{ method: 'cash', amount: 21500 }, { method: 'mpesa', amount: 30900 }, { method: 'card', amount: 4200 }] }),
  };
  function zreport() {
    const sh = shift();
    return {
      businessName: DEMO.business, currency: 'KES',
      shift: { ...sh, notes: null },
      byMethod: [{ method: 'cash', amount: 12350, orders: 21 }, { method: 'mpesa', amount: 18400, orders: 26 }, { method: 'card', amount: 4200, orders: 3 }],
      totals: { orderCount: 50, grossSales: 34950, refunds: 0, netSales: 34950, vat: 4820.69, ctl: 0, tips: 0, voidCount: 1, cashSales: 12350, floatIn: 0, floatOut: 0, expectedCash: 14350, expenses: 0 },
    };
  }
  window.__zreport = zreport;
  function shiftRows() {
    const st = S.confirmed ? 'confirmed' : S.awaiting ? 'awaiting' : 'open';
    return [
      { id: 'sh-1', device_id: 'dev-1', till: DEMO.tills[0], this_till: true, cashier: DEMO.cashier, opened_at: iso(420), closed_at: st === 'open' ? null : iso(5), state: st, force_closed: false,
        confirmed_by: st === 'confirmed' ? DEMO.manager : null, opening_float: 2000, orders: 50, sales: 34950,
        by_method: [{ method: 'cash', amount: 12350 }, { method: 'mpesa', amount: 18400 }, { method: 'card', amount: 4200 }],
        expected_cash: 14350, counted_cash: st === 'open' ? null : 14350, variance: st === 'open' ? null : 0, declare_codes: ['mpesa', 'card'] },
      { id: 'sh-2', device_id: 'dev-2', till: DEMO.tills[1], this_till: false, cashier: DEMO.cashier2, opened_at: iso(400), closed_at: st === 'open' ? null : iso(9), state: st, force_closed: false, confirmed_by: null,
        opening_float: 1000, orders: 31, sales: 21650, by_method: [{ method: 'cash', amount: 9150 }, { method: 'mpesa', amount: 12500 }],
        expected_cash: 10150, counted_cash: st === 'open' ? null : 10150, variance: st === 'open' ? null : 0, declare_codes: ['mpesa'] },
    ];
  }
  function branchDay() {
    const pm = { mpesa: 30900, cash: 21500, card: 4200 };
    return { source: 'cloud', scopeLabel: `${DEMO.branch} — all tills`, fallbackReason: null, localCoversBranch: false,
      summary: { totalRevenue: 56600, totalOrders: 81, avgOrderValue: 698.77, totalVat: 7806.9, paymentMethods: pm },
      paymentMethods: pm,
      hourly: [8,9,10,11,12,13,14,15].map((h, i) => ({ hour: h, revenue: [1200, 3400, 4100, 6900, 12800, 14600, 9800, 3800][i], orders: [2, 5, 6, 9, 17, 20, 14, 8][i] })),
      byTill: [{ device_id: 'dev-1', label: DEMO.tills[0], this_till: true, orders: 50, revenue: 34950 }, { device_id: 'dev-2', label: DEMO.tills[1], this_till: false, orders: 31, revenue: 21650 }],
      shifts: shiftRows(),
      topProducts: DEMO.topProducts,
      // Staff performance (main/branchDay.ts StaffRow): who rang up the day's sales, by payment method.
      byStaff: [
        { id: 'u-cashier', name: DEMO.cashier, orders: 50, revenue: 34950, avg: 699, by_method: [{ method: 'mpesa', amount: 18400 }, { method: 'cash', amount: 12350 }, { method: 'card', amount: 4200 }] },
        { id: 'u-cashier2', name: DEMO.cashier2, orders: 31, revenue: 21650, avg: 698.39, by_method: [{ method: 'mpesa', amount: 12500 }, { method: 'cash', amount: 9150 }] },
      ],
    };
  }
  window.__branchDay = branchDay;
  // ── 2026-12-06: the rest of the desktop training (table service, customers, the manager pages) ─────────────────────────
  // Each answer is shaped as the real main-process handler returns it (apps/desktop/src/main/ipc/*.ts), filled from DEMO.
  const prod = (name) => DEMO.products.find((p) => p.name === name);
  // A cart line as the POS keeps it (renderer lib/cart.ts CartItem), for a tab already open on the table map.
  let lineN = 0;
  const cartLine = (name, qty, sent = qty) => { const p = prod(name); return { product: p, quantity: qty, selectedVariants: [], selectedModifiers: [],
    unitPrice: p.price, lineTotal: p.price * qty, lineId: 'seed-' + (++lineN), sentQty: sent, kotSent: sent >= qty }; };
  // Held orders (main/ipc/held.ts): this POS's open tabs. scenario.tabs: two tables already eating (T2, T5).
  let held = null;
  const heldList = () => held || (held = (S.tabs && DEMO.type === 'restaurant') ? [
    { id: 'held_1', orderNumber: `${DEMO.code}-1038`, label: 'Table T2', orderType: 'dine_in', tableNumber: 'T2', cart: [cartLine('Nyama Choma 1kg', 1), cartLine('Ugali', 2), cartLine('Soda 500ml', 2)], heldAt: iso(35) },
    { id: 'held_2', orderNumber: `${DEMO.code}-1040`, label: 'Table T5', orderType: 'dine_in', tableNumber: 'T5', cart: [cartLine('Tilapia Whole', 1), cartLine('Chapati', 2), cartLine('Passion Juice', 2)], heldAt: iso(20) },
  ] : []);
  // order:detail (core/orderDetail.ts OrderDetail): the history's sale, with its items.
  const detailOf = (id) => {
    const i = orders().findIndex((o) => o.id === id); const o = orders()[i]; if (!o) return null;
    const items = (DEMO.orderLines[i] || []).map(([name, quantity, unit, opts = [], notes = null]) => ({ name, quantity, unit_price: unit, subtotal: unit * quantity, notes,
      options: opts, variants: opts.map((x) => ({ group: x.split(': ')[0], option: x.split(': ')[1], price: 0 })), modifiers: [] }));
    return { id: o.id, order_number: o.order_number, created_at: o.created_at, status: o.status, order_type: o.order_type, cashier_name: o.cashier_name, customer_name: null,
      table_number: o.order_type === 'dine_in' ? (i === 0 ? 'T3' : 'T6') : null, delivery_person: o.delivery_person ?? null, notes: null,
      subtotal: o.total, vat_amount: Math.round(o.total * 16 / 116 * 100) / 100, ctl_amount: 0, discount_amount: 0, offers: [], tip_amount: 0, delivery_fee: 0, delivery_free: false,
      total: o.total, refunded_amount: o.status === 'refunded' ? o.total : 0, refund_reason: null, void_reason: o.status === 'voided' ? 'Wrong items ordered' : null,
      voided_by_name: o.status === 'voided' ? DEMO.manager : null, items, payments: o.payments.map((p) => ({ ...p, reference: p.method === 'mpesa' ? 'SLK4H7Q2MX' : null, status: 'completed' })), source: 'till' };
  };
  // Expenses (main/shiftService.ts listExpenses rows), today's — and what a manager records now.
  let expenses = null;
  const expenseRows = () => expenses || (expenses = [
    { id: 'ex1', description: DEMO.spend.supplies, amount: 3200, created_at: iso(180), shift_id: null, paid_by_name: DEMO.manager, expense_category_id: 'e1', sync_status: 'synced', payment_method: 'cash', expense_type_name: 'Supplies', paid_by: 'u-manager' },
    { id: 'ex2', description: DEMO.spend.run, amount: 800, created_at: iso(300), shift_id: 'sh-1', paid_by_name: DEMO.cashier, expense_category_id: 'e2', sync_status: 'synced', payment_method: 'mpesa', expense_type_name: 'Transport', paid_by: 'u-cashier' },
  ]);
  // Credit sales to confirm (main/creditConfirm.ts CreditSaleView), from the business's account customers.
  let credit = null;
  const creditRows = () => credit || (credit = (DEMO.credit || []).map(([customer, amount, minAgo, cashier], k) => ({ order_id: 'cs' + (k + 1), order_number: `${DEMO.code}-0${120 + k}`,
    branch_id: BR, branch_name: DEMO.branch, customer_id: 'cu' + (k + 1), customer_name: customer, amount, state: 'awaiting', source: 'till', over_limit: false,
    cashier_name: cashier === 2 ? DEMO.cashier2 : DEMO.cashier, approved_by_name: DEMO.manager, decided_by_name: null, decided_at: null, dispute_reason: null, sold_at: iso(minAgo) })));
  // Offers (core/offers.ts Offer), every field the cloud keeps.
  const offerBlank = { spend_type: 'percent', applies_to: 'all', product_ids: [], category_ids: [], buy_qty: 2, get_qty: 1, get_product_id: null, min_spend: 0, meal_items: [],
    start_date: null, end_date: null, days: null, start_time: null, end_time: null, branch_ids: null, active: true };
  let offerList = null;
  const offerRows = () => offerList || (offerList = (DEMO.offerRows || []).map((o) => ({ ...offerBlank, ...o, editable: true })));
  // Transfers (lib/posApi StockTransfer), between this branch and the other one.
  let transfers = null;
  const tItem = (k, name, quantity) => { const p = prod(name); return { id: 'ti' + k, product_id: p.id, quantity, quantity_received: null, products: { name } }; };
  const transferRows = () => transfers || (transfers = (DEMO.transfers || []).map(([n, dir, status, minAgo, items, notes], k) => ({ id: 'tr' + (k + 1), transfer_number: n, status,
    from_branch_id: dir === 'in' ? DEMO.otherBranch.id : BR, to_branch_id: dir === 'in' ? BR : DEMO.otherBranch.id,
    from_branch_name: dir === 'in' ? DEMO.otherBranch.name : DEMO.branch, to_branch_name: dir === 'in' ? DEMO.branch : DEMO.otherBranch.name,
    notes: notes || null, receipt_note: null, created_at: iso(minAgo), stock_transfer_items: items.map(([name, q], j) => tItem(`${k}${j}`, name, q)) })));
  Object.assign(F, {
    // The choices an item asks for (main/ipc/catalogue.ts: variant_groups / modifier_groups rows of that product).
    'pos:getVariants': (pid) => JSON.parse(JSON.stringify(DEMO.variantGroups[pid] || [])),
    'pos:getModifiers': (pid) => JSON.parse(JSON.stringify(DEMO.modifierGroups[pid] || [])),
    'held:list': () => heldList(),
    'held:hold': (order = {}) => { const h = { id: `held_${Date.now()}`, heldAt: new Date().toISOString(), ...order, cart: order.cart ?? [] }; heldList().push(h); return h; },
    'held:recall': ({ id } = {}) => { const l = heldList(); const k = l.findIndex((h) => h.id === id); return k < 0 ? null : l.splice(k, 1)[0]; },
    'held:delete': ({ id } = {}) => { const l = heldList(); const k = l.findIndex((h) => h.id === id); if (k >= 0) l.splice(k, 1); return true; },
    'held:import': () => ({ imported: 0 }),
    // Send to kitchen (main/ipc/sale.ts, kitchen.ts): the tickets queued, nothing skipped; the ledger recorded.
    'escpos:printProduction': () => ({ ok: true, skipped: [] }),
    'kitchen:sent': ({ lines } = {}) => ({ recorded: Array.isArray(lines) ? lines.length : 0 }),
    'kitchen:move': () => ({ printed: true, skipped: [] }),
    'escpos:printBill': () => ({ ok: true }),
    'escpos:reprintReceiptForOrder': () => ({ ok: true }),
    'order:detail': (id) => { const d = detailOf(id); return d ? { ok: true, detail: d, canReprint: S.role === 'manager' } : { ok: false, error: 'Could not read this order.' }; },
    // The customer for a sale (main/ipc/customerDetails.ts, credit.ts customer:create).
    'customer:saleInfo': () => ({ etimsEnabled: false, seesContacts: true }),
    'customerDisplay:askable': () => ({ allowed: false, why: 'Turn on "The customer screen is a touch screen" in the Customer screen setup.', touch: false, licensed: true }),
    'customer:create': ({ name } = {}) => ({ ok: true, customer: { id: 'cu-new', name } }),
    'customer:loyaltyPoints': () => null,
    // Manager › Settings (main/ipc/branchSettings.ts, customerDisplay.ts).
    'pos:categoryLayout': () => ({ layout: 'panel' }),
    'pos:onscreenKeyboard': () => ({ value: 'on' }),
    'customerDisplay:status': () => ({ choice: { enabled: false, displayId: null }, screens: [{ id: 1, n: 1, width: 1280, height: 800, primary: true }], open: false, on: null, note: null }),
    'customerDisplay:update': () => ({ ok: true }),
    // The reports' scope line (main/managerReports.ts getReportScope): a plain POS, its own records.
    'manager:reportScope': () => ({ terminalCode: `${DEMO.code}-T1`, deviceRole: 'till', coversBranch: false,
      scopeLabel: `This POS only (${DEMO.code}-T1) — other points of sale are not included`, earliestOrder: iso(60 * 24 * 62) }),
    // The Overview's tables (main/managerReports.ts getTableOccupancy): the dining tables.
    'manager:tableOccupancy': () => (DEMO.type === 'restaurant' ? F['pos:getTables']().map((t) => ({ id: t.id, name: t.name, capacity: t.capacity, slot_type: 'dining', pos_x: null, pos_y: null, zone: null, shape: null, sort_order: t.sort_order })) : []),
    'manager:stockLevels': () => (DEMO.stock || []).map(([name, quantity, low]) => { const p = prod(name); const c = DEMO.cats.find((x) => x.id === p.category_id);
      return { product_id: p.id, quantity, low_stock_threshold: low, product_name: name, category_id: p.category_id, category_name: c ? c.name : null }; }).sort((a, b) => a.quantity - b.quantity),
    // Expenses (main/ipc/expenses.ts).
    'expense:categories': () => [{ id: 'e1', name: 'Supplies' }, { id: 'e2', name: 'Transport' }, { id: 'e3', name: 'Repairs' }],
    'expense:range': (r = {}) => { const today = !r.preset || r.preset === 'today'; const rows = today ? expenseRows() : expenseRows();
      return { rows, total: rows.reduce((a, e) => a + e.amount, 0), label: today ? 'Today' : String(r.preset) }; },
    'expense:create': ({ description, amount, expense_category_id, category_name, payment_method } = {}) => {
      expenseRows().unshift({ id: 'ex' + (expenseRows().length + 1), description, amount: Number(amount), created_at: new Date().toISOString(), shift_id: S.shiftOpen ? 'sh-1' : null,
        paid_by_name: DEMO.manager, expense_category_id: expense_category_id ?? null, sync_status: 'synced', payment_method: payment_method || 'cash', expense_type_name: category_name ?? null, paid_by: 'u-manager' });
      return { id: 'ex-new', approvedBy: DEMO.manager };
    },
    // Credit sales (main/ipc/credit.ts).
    'credit:list': () => ({ online: true, saved_at: null, rows: creditRows(), refused: [] }),
    'credit:decide': ({ orderId, decision, reason } = {}) => { const r = creditRows().find((x) => x.order_id === orderId);
      if (r) Object.assign(r, { state: decision === 'confirm' ? 'confirmed' : 'disputed', decided_by_name: DEMO.manager, decided_at: new Date().toISOString(), dispute_reason: decision === 'dispute' ? reason : null });
      return { state: 'saved' }; },
    // Offers (main/ipc/branchSettings.ts: the cloud's /api/offers; pos:offers the till's own copy for selling).
    'manage:offers': () => offerRows(),
    'manage:saveOffer': (o = {}) => { const l = offerRows(); const k = l.findIndex((x) => x.id && x.id === o.id);
      const row = { ...offerBlank, ...o, id: o.id || 'of' + (l.length + 1), editable: true }; if (k >= 0) l[k] = row; else l.push(row); return row; },
    'manage:deleteOffer': (id) => { const l = offerRows(); const k = l.findIndex((x) => x.id === id); if (k >= 0) l.splice(k, 1); return { ok: true }; },
    // Stock › Wastage (main/ipc/stock.ts): online, so it is recorded at once with its reference.
    'wastage:record': () => ({ client_id: 'w-1', state: 'saved', ref: 'WST-0031' }),
    // Stock › Transfers (main/ipc/stock.ts: the cloud's answer, { ok, data }).
    'transfers:list': () => ({ ok: true, data: transferRows(), branch_id: BR }),
    'transfers:branches': () => ({ ok: true, data: [{ id: DEMO.otherBranch.id, name: DEMO.otherBranch.name }] }),
    'transfers:create': ({ to_branch_id, items = [], notes } = {}) => { const l = transferRows(); const n = `TR-00${40 + l.length}`;
      l.unshift({ id: 'tr' + (l.length + 1), transfer_number: n, status: 'pending', from_branch_id: BR, to_branch_id, from_branch_name: DEMO.branch, to_branch_name: DEMO.otherBranch.name,
        notes: notes || null, receipt_note: null, created_at: new Date().toISOString(),
        stock_transfer_items: items.map((i, j) => ({ id: 'tn' + j, product_id: i.product_id, quantity: i.quantity, quantity_received: null, products: { name: DEMO.products.find((p) => p.id === i.product_id).name } })) });
      return { ok: true, data: { transfer_number: n } }; },
    // Stock › Labels (main/ipc/labels.ts labels:setup): the business's label (the default), this POS's printer, the items.
    'labels:setup': () => ({ settings: null, from: 'default', printer: { path: 'windows', windowsPrinter: '', rawTarget: '', escposTarget: '', escposWidthMm: 80, escposMode: 'gsk' },
      products: DEMO.products.map((x) => { const c = DEMO.cats.find((k) => k.id === x.category_id); return { id: x.id, name: x.name, barcode: x.barcode ?? null, price: x.price, category_id: x.category_id ?? null, category: c ? c.name : null }; }),
      business: { name: DEMO.business, currency: 'KES', type: DEMO.type }, receiptPrinter: { target: 'printer:Receipt printer', paperWidthMm: 80 }, canSaveForBusiness: S.role === 'manager',
      numbering: null, barcodes: DEMO.products.map((x) => x.barcode).filter(Boolean), canGenerate: S.role === 'manager' }),
    'labels:save': ({ settings, printer } = {}) => ({ ok: true, settings: settings ?? null, printer: printer ?? null, cloud: settings ? 'saved' : null }),
    'labels:print': ({ items = [] } = {}) => ({ ok: true, labels: items.reduce((a, i) => a + (Number(i.copies) || 0), 0), skipped: [], generated: [] }),
    // Settings › Printing (main/ipc/menu.ts localStations + the cloud's /api/stations/unassigned; main/printService.ts listPrinters).
    'manage:listStations': () => JSON.parse(JSON.stringify(DEMO.stations || [])),
    'manage:unassignedCategories': () => DEMO.cats.filter((c) => !(DEMO.stations || []).some((st) => st.category_ids.includes(c.id))).map((c) => ({ id: c.id, name: c.name })),
    'print:list': () => DEMO.printers.map((x, k) => ({ name: x.name, displayName: x.name, isDefault: k === DEMO.printers.length - 1, status: 0, options: {} })),
    'print:probe': () => ({ ok: true, state: 'Ready' }),
    // Settings › Staff (main/ipc/staff.ts: the cloud's /api/staff and /api/staff/roles).
    'manage:listRoles': () => [{ id: 'r-owner', name: 'Owner', is_owner_role: true, assignable: false }, { id: 'r-manager', name: 'Manager', is_owner_role: false, assignable: true },
      { id: 'r-cashier', name: 'Cashier', is_owner_role: false, assignable: true }],
    'manage:listStaff': () => [[ 'u-manager', DEMO.manager, 'r-manager', 'Manager', true ], [ 'u-cashier', DEMO.cashier, 'r-cashier', 'Cashier', false ], [ 'u-cashier2', DEMO.cashier2, 'r-cashier', 'Cashier', false ]]
      .map(([id, name, role_id, role, can_authorize]) => ({ id, name, role_id, roles: { id: role_id, name: role }, status: 'active', can_authorize, branch_ids: [BR] })),
    'transfers:status': ({ id, status, received_items, receipt_note } = {}) => { const t = transferRows().find((x) => x.id === id); if (!t) return { ok: false, error: 'No such transfer.' };
      t.status = status; if (receipt_note) t.receipt_note = receipt_note;
      if (received_items) for (const r of received_items) { const i = t.stock_transfer_items.find((x) => x.product_id === r.product_id); if (i) i.quantity_received = r.quantity_received;
        // Received here: the stock is in this branch now (Stock levels).
        const st = (DEMO.stock || []).find((x) => x[0] === (i && i.products.name)); if (st && status === 'received') st[1] += Number(r.quantity_received) || 0; }
      return { ok: true, data: t }; },
  });
  window.__F = F; window.__DATA = { DEMO, orders, shift, me, iso, S };
  window.__unknown = new Set();
  window.__ipc = async (ch, ...args) => {
    const extra = window.__EXTRA && window.__EXTRA[ch];
    if (extra) return extra(...args);
    if (F[ch]) return F[ch](...args);
    window.__unknown.add(ch);
    return null;
  };
})();
