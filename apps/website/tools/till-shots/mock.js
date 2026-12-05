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
    : { staff: { id: 'u-cashier', name: DEMO.cashier }, role: 'cashier', permissions: { 'pos.sell': true }, branchId: BR, branchName: DEMO.branch });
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
  const modifierGroups = { p3: [{ id: 'mg1', name: 'Dips', options: [{ name: 'Garlic', price: 50 }, { name: 'Peri-peri', price: 50 }], modifier_options: [{ name: 'Garlic', price: 50 }, { name: 'Peri-peri', price: 50 }] }] };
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
    topProducts: [{ name: 'Nyama Choma 1kg', qty: 11, revenue: 15950 }, { name: 'Chicken Wings', qty: 14, revenue: 9100 }, { name: 'Chips Masala', qty: 24, revenue: 7200 }, { name: 'Tilapia Whole', qty: 4, revenue: 6000 }, { name: 'Passion Juice', qty: 22, revenue: 5500 }],
    spend: { supplies: 'Charcoal & gas', run: 'Market run', bulk: 'Cooking oil (20L)', repair: 'Fridge service' },
    offers: [{ id: 'of1', name: 'Happy Hour -20%', kind: 'percent', value: 20, scope: 'category', active: true }, { id: 'of2', name: 'Lunch Combo', kind: 'combo', value: 650, scope: 'items', active: true }],
    printers: [{ id: 'pr1', name: 'Kitchen printer', kind: 'kitchen' }, { id: 'pr2', name: 'Receipt printer', kind: 'receipt' }],
  };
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
    'pos:getVariants': () => [{ id: 'vg1', name: 'Spice', required: true, variant_options: [{ id: 'vo1', name: 'Normal', price_adjustment: 0 }, { id: 'vo2', name: 'Spicy', price_adjustment: 0 }] }],
    'pos:getModifiers': () => [],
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
    'held:list': () => [],
    'expense:categories': () => [{ id: 'e1', name: 'Supplies' }, { id: 'e2', name: 'Transport' }],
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
    'manager:tableOccupancy': () => [],
    'manage:listStations': () => [],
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
    'manager:stockLevels': () => [],
    'branchStock:requests': () => [],
    'manager:reportScope': () => ({ scope: 'branch', label: `${DEMO.branch} — all tills`, source: 'cloud', canPickTill: true, tills: [{ device_id: 'dev-1', label: DEMO.tills[0], this_till: true }, { device_id: 'dev-2', label: DEMO.tills[1], this_till: false }] }),
    'manager:branchOrders': () => orders().map((o) => ({ ...o, branch_id: BR, branch_name: DEMO.branch, items: [], item_count: 3, till_label: o.cashier_id === 'u-cashier' ? DEMO.tills[0] : DEMO.tills[1] })),
    'manage:listProducts': () => DEMO.products,
    'manage:listCategories': () => DEMO.cats,
    'manage:listCombos': () => [],
    'manage:cachedMenu': () => ({ products: DEMO.products, categories: DEMO.cats, combos: [], updatedAt: iso(30) }),
    'wastage:items': () => ({ source: 'cloud', items: DEMO.products.map((p) => ({ kind: 'product', id: p.id, name: p.name, unit: 'each', by_piece: false, stocked: true, held: null, cost: null })) }),
    'batches:expiring': () => ({ online: true, batches: [] }),
    'wastage:state': () => ({ pending: [], refused: [] }),
    'manage:getCashierHistoryMethods': () => ['cash', 'mpesa', 'card'],
    'manage:getMpesa': () => ({ mode: 'buygoods', tillNumber: '123456', storeNumber: null, enabled: true, perBranch: false }),
    'manage:listPaymentMethods': () => [{ code: 'cash', name: 'Cash', enabled: true, system: true }, { code: 'mpesa', name: 'M-Pesa', enabled: true, system: true }, { code: 'card', name: 'Card', enabled: true, system: true }, { code: 'glovo', name: 'Glovo', enabled: true, system: false }],
    'manage:getContinuousOperation': () => ({ enabled: false }),
    'customerDisplay:askable': () => false,
    'customerDisplay:status': () => ({ connected: false, enabled: false }),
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
    'expense:range': () => [
      { id: 'ex1', category: 'Supplies', category_id: 'e1', amount: 3200, note: DEMO.spend.supplies, created_at: iso(180), cashier_name: DEMO.manager },
      { id: 'ex2', category: 'Transport', category_id: 'e2', amount: 800, note: DEMO.spend.run, created_at: iso(300), cashier_name: DEMO.cashier },
    ],
    // Sales reports (Shift report, Monthly pack, Credit sales)
    'manager:branchShifts': () => shiftRows(),
    'shift:history': () => shiftRows(),
    'monthly:get': (month) => {
      const m = (typeof month === 'string' && /^\d{4}-\d{2}/.test(month)) ? month.slice(0, 7) : new Date(now).toISOString().slice(0, 7);   // 'YYYY-MM'
      const monthName = new Date(m + '-01').toLocaleString('en-KE', { month: 'long', year: 'numeric' });
      const daySales = [38400, 41200, 36800, 44100, 52300, 61800, 58200, 33900, 39500, 42700, 47600, 55400, 63200, 60100, 35800, 41900, 44300, 49100, 57800, 66200, 62400, 37100, 43600, 45900, 51200, 59700, 68300, 64100, 39800, 46200];
      const methods = ['cash', 'mpesa', 'card'];
      const rows = daySales.map((s, i) => {
        const cash = Math.round(s * 0.33), mpesa = Math.round(s * 0.55), card = s - cash - mpesa;
        const expected = cash + 2000, counted = expected - (i % 7 === 3 ? 350 : 0);
        return { day: `${m}-${String(i + 1).padStart(2, '0')}`, byMethod: { cash, mpesa, card }, total: s, expected, counted, variance: counted - expected, cashiers: [i % 2 ? DEMO.cashier2 : DEMO.cashier], remarks: i % 7 === 3 ? ['Short KES 350'] : [] };
      });
      const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
      const byMethod = { cash: sum((r) => r.byMethod.cash), mpesa: sum((r) => r.byMethod.mpesa), card: sum((r) => r.byMethod.card) };
      const expected = sum((r) => r.expected), counted = sum((r) => r.counted);
      const books = methods.map((mm) => {
        const label = mm === 'cash' ? 'Cash' : mm === 'mpesa' ? 'M-Pesa' : 'Card';
        let bal = 0;
        const brows = rows.map((r) => { const sales = r.byMethod[mm]; bal += sales; return { day: r.day, sales, otherIn: 0, expenses: 0, paidOut: 0, drawings: 0, deposits: 0, charges: 0, balance: bal }; });
        return { method: mm, label, opening: 0, rows: brows, totals: { sales: byMethod[mm], otherIn: 0, expenses: 0, paidOut: 0, drawings: 0, deposits: 0, charges: 0 }, closing: bal };
      });
      const pack = {
        title: `Monthly pack — ${monthName}`, methods,
        summary: { rows, byMethod, total: sum((r) => r.total), expected, counted, variance: counted - expected },
        expenses: {
          days: [
            { day: `${m}-03`, lines: [{ type: 'Supplies', description: DEMO.spend.supplies, amount: 3200, method: 'cash', by: DEMO.manager }], total: 3200 },
            { day: `${m}-12`, lines: [{ type: 'Transport', description: DEMO.spend.run, amount: 800, method: 'cash', by: DEMO.cashier }, { type: 'Supplies', description: DEMO.spend.bulk, amount: 1500, method: 'mpesa', by: DEMO.manager }], total: 2300 },
            { day: `${m}-21`, lines: [{ type: 'Repairs', description: DEMO.spend.repair, amount: 4500, method: 'mpesa', by: DEMO.manager }], total: 4500 },
          ],
          byType: [{ type: 'Supplies', amount: 4700 }, { type: 'Transport', amount: 800 }, { type: 'Repairs', amount: 4500 }],
          byMethod: [{ method: 'cash', amount: 4000 }, { method: 'mpesa', amount: 6000 }],
          total: 10000,
        },
        books,
      };
      return { ok: true, data: pack };
    },
    'monthly:movements': () => ({ ok: true, data: [] }),
    'transfers:list': () => [],
    'labels:setup': () => ({ enabled: false, printer: null, template: 'default', dpi: 203, widthMm: 40, heightMm: 30, fields: ['name', 'price', 'barcode'] }),
    'print:list': () => DEMO.printers,
    'manage:offers': () => DEMO.offers.map((o) => ({ starts_at: iso(600), ends_at: null, ...o })),
    'credit:awaiting': () => [],
    'branchClose:overview': () => ({ branchName: DEMO.branch, businessDate: new Date(now).toISOString().slice(0, 10), shifts: shiftRows(), unreconciledShifts: 0, expectedCash: 24700, countedCash: 24700, variance: 0, byMethod: [{ method: 'cash', amount: 21500 }, { method: 'mpesa', amount: 30900 }, { method: 'card', amount: 6600 }] }),
    'credit:list': () => [
      { id: 'cr1', customer: 'Acme Offices', name: 'Acme Offices', phone: '0722 000 111', outstanding: 12400, balance: 12400, orders: 6, oldest_at: iso(60 * 24 * 9), last_order_at: iso(60 * 26) },
      { id: 'cr2', customer: 'Riverside Apartments', name: 'Riverside Apartments', phone: '0733 222 333', outstanding: 5600, balance: 5600, orders: 3, oldest_at: iso(60 * 24 * 4), last_order_at: iso(60 * 50) },
      { id: 'cr3', customer: 'Juma (staff)', name: 'Juma (staff)', phone: '0711 555 777', outstanding: 1800, balance: 1800, orders: 2, oldest_at: iso(60 * 24 * 2), last_order_at: iso(60 * 20) },
    ],
  };
  function zreport() {
    const sh = shift();
    return {
      businessName: DEMO.business, currency: 'KES',
      shift: { ...sh, notes: null },
      byMethod: [{ method: 'cash', amount: 12350, orders: 21 }, { method: 'mpesa', amount: 18400, orders: 26 }, { method: 'card', amount: 4200, orders: 3 }],
      totals: { orderCount: 53, grossSales: 38400, refunds: 0, netSales: 38400, vat: 5296.55, ctl: 0, tips: 0, voidCount: 1, cashSales: 12350, floatIn: 0, floatOut: 0, expectedCash: 14350, expenses: 0 },
    };
  }
  window.__zreport = zreport;
  function shiftRows() {
    const st = S.confirmed ? 'confirmed' : S.awaiting ? 'awaiting' : 'open';
    return [
      { id: 'sh-1', device_id: 'dev-1', till: DEMO.tills[0], this_till: true, cashier: DEMO.cashier, opened_at: iso(882), closed_at: st === 'open' ? null : iso(5), state: st, force_closed: false,
        confirmed_by: st === 'confirmed' ? DEMO.manager : null, opening_float: 2000, orders: 108, sales: 41250,
        by_method: [{ method: 'cash', amount: 12350 }, { method: 'mpesa', amount: 18400 }, { method: 'card', amount: 4200 }],
        expected_cash: 14550, counted_cash: st === 'open' ? null : 14200, variance: st === 'open' ? null : -350, declare_codes: ['mpesa', 'card'] },
      { id: 'sh-2', device_id: 'dev-2', till: DEMO.tills[1], this_till: false, cashier: DEMO.cashier2, opened_at: iso(400), closed_at: st === 'open' ? null : iso(9), state: st, force_closed: false, confirmed_by: null,
        opening_float: 1000, orders: 31, sales: 21650, by_method: [{ method: 'cash', amount: 9150 }, { method: 'mpesa', amount: 12500 }],
        expected_cash: 10150, counted_cash: st === 'open' ? null : 10150, variance: st === 'open' ? null : 0, declare_codes: ['mpesa'] },
    ];
  }
  function branchDay() {
    const pm = { mpesa: 33500, cash: 21650, card: 4900 };
    return { source: 'cloud', scopeLabel: `${DEMO.branch} — all tills`, fallbackReason: null, localCoversBranch: false,
      summary: { totalRevenue: 60050, totalOrders: 84, avgOrderValue: 714.88, totalVat: 8282.76, paymentMethods: pm },
      paymentMethods: pm,
      hourly: [8,9,10,11,12,13,14,15].map((h, i) => ({ hour: h, revenue: [1200, 3400, 4100, 6900, 12800, 14600, 9800, 7250][i], orders: [2, 5, 6, 9, 17, 20, 14, 11][i] })),
      byTill: [{ device_id: 'dev-1', label: DEMO.tills[0], this_till: true, orders: 53, revenue: 38400 }, { device_id: 'dev-2', label: DEMO.tills[1], this_till: false, orders: 31, revenue: 21650 }],
      shifts: shiftRows(),
      topProducts: DEMO.topProducts,
    };
  }
  window.__branchDay = branchDay;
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
