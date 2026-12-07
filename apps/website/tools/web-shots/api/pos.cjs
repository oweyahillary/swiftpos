// The web POS ("Open POS", /pos/cashier): its session, its catalogue and everything it does at the counter — routes/auth.ts
// POST /pos-session; routes/pos.ts GET /init and /stock-view; routes/shifts.ts (the drawer: current, the tills, the web
// POS's own drawer, open, close, confirm, cash in/out, expense, a shift's figures); routes/orders.ts POST / (a sale),
// /open (sent to the kitchen), /:id/pay; routes/mpesa.ts (the M-Pesa prompt: answered here as paid by the customer —
// nothing ever leaves the PC). Writes change D, so the order history, the shift, the Z report and the dashboard agree.
// The calls the POS shares with the dashboard (printers, tables, order history, void/refund, the Z report...) are in
// _pos-shared.cjs, loaded early so the area that owns each one answers it.
//
// Scenario keys (a lesson's segment): posShift: 'open' — the person already has their own drawer open on the branch's
// web POS since 08:00 (float KES 2,000, a few sales), so the POS opens straight on the selling screen; posBranch (default
// br-1) — the branch of that drawer.
const fs = require('fs'); const path = require('path');
const { status, r2, byId } = require('./util.cjs');
// The demo's product photos (/demo-products/<name>.webp) live in apps/website/public, which the web app on :5190 does not
// serve: the POS gets each one inline (a data: URL), read once.
const PHOTOS = path.join(__dirname, '..', '..', '..', 'public');
const photoCache = {};
const photo = (u) => {
  if (!u || !u.startsWith('/demo-products/')) return u;
  if (!(u in photoCache)) { try { photoCache[u] = 'data:image/webp;base64,' + fs.readFileSync(path.join(PHOTOS, u)).toString('base64'); } catch { photoCache[u] = null; } }
  return photoCache[u];
};

module.exports = (r, D) => {
  const X = D.ext.pos ||= { seq: 0, stk: {}, floats: [], confirms: {} };
  const name = (id) => (D.users.find((u) => u.id === id) || {}).name || 'Unknown';
  const branch = (id) => byId(D.branches, id) || D.branches[0];
  const webTillName = (bid) => `${branch(bid).name} Web POS`;
  const nowIso = () => { X.seq++; return D.iso(new Date(+D.now + X.seq * 20000)); };
  const today = D.ymd(D.now);

  // ── The person's own drawer on the branch's web POS (scenario posShift: 'open') ───────────────────────────────────────
  const webShift = (bid, opener, openedAt, float) => {
    const sh = { id: `sh-web-${bid}-${D.shifts.length}`, business_id: D.BIZ, branch_id: bid, cashier_id: opener.id, cashier_name: opener.name, opened_by: opener.id,
      device_id: null, terminal_code: null, till_name: webTillName(bid), opened_at: openedAt, closed_at: null, status: 'open', opening_float: float,
      closing_float: null, expected_cash: 0, cash_variance: null, notes: null, created_at: openedAt, updated_at: openedAt, confirmed_by: null, confirmed_at: null,
      opened_via: 'web', declared_methods: null, closed_by: null, close_method: null };
    D.shifts.push(sh); return sh;
  };
  if (D.scenario.posShift === 'open' && !X.seeded) {
    X.seeded = true;
    const bid = D.scenario.posBranch || D.me.branch_id || 'br-1';
    const sh = webShift(bid, D.me, D.iso(D.at(0, 8, 0)), 2000);
    // A few of the morning's sales were rung on it: copies of today's sales at the branch, as this person's.
    const src = D.orders.filter((o) => o.branch_id === bid && o.status === 'completed' && D.ymd(new Date(o.created_at)) === today).slice(0, 7);
    src.forEach((o, i) => {
      const id = `o-web-${bid}-${i + 1}`; const when = D.iso(D.at(0, 9 + i, 12 + i * 5));
      const method = ['cash', 'mpesa', 'cash', 'mpesa', 'card', 'mpesa', 'cash'][i];
      D.orders.push({ ...o, id, order_number: `${branch(bid).code}-W${String(101 + i)}`, shift_id: sh.id, device_id: null, till_name: sh.till_name,
        cashier_id: D.me.id, cashier_name: D.me.name, created_at: when, updated_at: when, order_type: D.food ? (i % 3 ? 'dine_in' : 'takeaway') : 'retail',
        table_number: D.food && i % 3 ? 'T' + (2 + i) : null, delivery_person: null,
        items: o.items.map((it, j) => ({ ...it, id: `${id}-i${j}`, order_id: id, created_at: when })),
        payments: [{ id: `${id}-p`, order_id: id, business_id: D.BIZ, branch_id: bid, method, amount: o.total, status: 'completed', created_at: when,
          reference: method === 'mpesa' ? 'SK' + (7340000 + i * 917).toString(36).toUpperCase() + 'Q' : null }] });
    });
  }
  const openDrawers = (bid) => D.shifts.filter((s) => s.branch_id === bid && s.status === 'open');
  const myWebDrawer = (bid) => openDrawers(bid).find((s) => !s.device_id);

  // ── POST /api/auth/pos-session (auth.ts): the dashboard person opens the POS at a branch. ─────────────────────────────
  r('POST', '/api/auth/pos-session', ({ body }) => {
    const mine = D.isOwner ? D.branches : D.branches.filter((b) => b.id === D.me.branch_id);
    const list = mine.map((b) => ({ id: b.id, name: b.name, licensed: b.desktop_licensed }));
    const staff = { id: D.me.id, name: D.me.name, role: D.me.role_name };
    const asked = body.branch_id || null;
    if (asked && !mine.some((b) => b.id === asked)) return status(403, { error: 'You are not assigned to this branch', code: 'NOT_YOUR_BRANCH' });
    const branchId = asked || (mine.length === 1 ? mine[0].id : null);
    if (!branchId) return { needsBranchSelection: true, staff, branchId: null, branches: list };
    return { accessToken: D.token(), refreshToken: 'demo-refresh', token: D.token(), staff, permissions: { '*': true }, branchId, branches: list,
      needsBranchSelection: false, fromDashboard: true };
  });

  // ── GET /api/pos/init (pos.ts buildInit): the menu with this branch's prices, and the POS's settings. ─────────────────
  r('GET', '/api/pos/init', ({ q }) => {
    const bid = q.branch_id || 'br-1';
    const catById = Object.fromEntries(D.categories.map((c) => [c.id, c]));
    // The catalogue area's data when it is there (D.ext.catalogue): items off this branch's menu, combo meals, offers.
    const C = D.ext.catalogue || {};
    const hidden = (pid) => ((C.hidden || {})[pid] || []).includes(bid);
    const products = D.products.filter((p) => p.status === 'active' && !hidden(p.id)).map((p) => ({ ...p, image_url: photo(p.image_url),
      categories: catById[p.category_id] ? { name: catById[p.category_id].name, color: catById[p.category_id].color } : null, branch_price: null }));
    const comboItems = {};
    Object.entries(C.comboItems || {}).forEach(([id, items]) => { if (!products.some((p) => p.id === id)) return;
      comboItems[id] = items.slice().sort((a, b) => a.sort_order - b.sort_order).map((ci) => { const x = byId(D.products, ci.product_id) || {};
        return { product_id: ci.product_id, name: x.name, quantity: ci.quantity, is_kitchen: !!(catById[x.category_id] || {}).is_kitchen, category_id: x.category_id || null }; }); });
    const offers = (C.offers || []).filter((o) => o.active && !o.deleted_at && (!o.branch_ids || o.branch_ids.includes(bid)));
    const variantsByProduct = {};
    D.variantGroups.forEach((g) => { (variantsByProduct[g.product_id] ||= []).push(g); });
    const mpesa = { kind: 'buy_goods', number: D.food ? '5123456' : '5234567', account: null };
    return {
      products, comboItems,
      branding: { accentHex: D.business.accent, logoPng: null, logoUrl: D.business.logo_url, logoReceipt: null, receiptLogoEnabled: false, primaryHex: null, secondaryHex: null },
      themeId: null, themesPremium: true, branchBranding: null,
      receiptHeader: `${D.business.name}\n${branch(bid).address}\nTel ${D.business.phone}`, continuousOperation: false, businessDayCutoff: 0,
      paymentMethodsEnabled: null, platformPrices: { rounding: 'exact', rules: {} }, posCategoryLayout: 'panel', posOnscreenKeyboard: 'on', support: null,
      webPosEnabled: true, receiptFooter: 'Thank you, karibu tena!', receiptPayLabel: 'Buy Goods', receiptPayNumber: mpesa.number, mpesa,
      kitchenExclusions: D.food ? ['Passion Juice', 'Soda 500ml', 'Water 500ml'] : [],
      noteQuickPicks: D.food ? ['No onions', 'Extra spicy', 'Well done', 'Take away packing'] : ['Carrier bag', 'Deliver later'],
      scaleBarcodes: null, customerScreen: null,
      posFeatures: { delivery_fee: false, cashier_own_history: false, cashier_no_reprint: false, pay_later_tabs: false, pay_before_kitchen: false, login_codes: false,
        cashier_no_money_out: false, approval_pin: false, stock_zero_sold_out: false, stock_zero_hide: false, rooms: false,
        blind_shift_close: true, confirm_shows_cashier_figures: true, kitchen_void_approval: true },
      attendanceDevice: false, etimsEnabled: false,
      reversalRules: { voidWindowMinutes: 30, offlineVoid: false, offlineRefund: false, freeDeliveryAllowed: false, freeDeliveryOver: null },
      stockCount: null, offers,
      categories: D.categories, menus: D.menus.map((m) => ({ id: m.id, name: m.name, sort_order: m.sort_order, active: true, color: null, icon: null, availability: null })),
      paymentMethods: [], branchId: 'br-1', pricingBranchId: bid, loyaltyEnabled: false, variantsByProduct,
      businessType: D.business.type, businessName: D.business.name, currency: 'KES', vatRate: 16, ctlRate: D.business.ctl_rate, maxDiscountPct: 50,
    };
  });
  // pos.ts GET /stock-view: the owner's "When stock reaches zero" is "sell" for the demo (nothing greyed).
  r('GET', '/api/pos/stock-view', () => ({ mode: 'sell', levels: {}, combos: {} }));

  // ── The drawer (shifts.ts) ─────────────────────────────────────────────────────────────────────────────────────────────
  // A drawer's money (shifts.ts expectedCash / computeExpectedCashParts): float + cash sales + cash in − cash out − cash expenses.
  const shiftOrders = (id) => D.orders.filter((o) => o.shift_id === id && o.status === 'completed');
  const floatsOf = (id) => X.floats.filter((f) => f.shift_id === id);
  const expensesOf = (id) => D.expenses.filter((e) => e.shift_id === id);
  const money = (s) => {
    const cashSales = r2(shiftOrders(s.id).reduce((a, o) => a + o.payments.filter((p) => p.method === 'cash' && p.status === 'completed').reduce((b, p) => b + p.amount, 0), 0));
    const fin = r2(floatsOf(s.id).filter((f) => f.type === 'float_in').reduce((a, f) => a + f.amount, 0));
    const fout = r2(floatsOf(s.id).filter((f) => f.type === 'float_out').reduce((a, f) => a + f.amount, 0));
    const exp = r2(expensesOf(s.id).filter((e) => e.payment_method === 'cash').reduce((a, e) => a + e.amount, 0));
    return { cashSales, fin, fout, exp, expected: r2(s.opening_float + cashSales + fin - fout - exp) };
  };
  const byMethod = (id) => {
    const m = {}; shiftOrders(id).forEach((o) => o.payments.forEach((p) => { if (p.status !== 'completed') return; const v = m[p.method] ||= { method: p.method, orders: 0, amount: 0 }; v.orders++; v.amount = r2(v.amount + p.amount); }));
    return Object.values(m);
  };
  const byCashier = (id) => {
    const m = {}; shiftOrders(id).forEach((o) => { const v = m[o.cashier_id] ||= { name: name(o.cashier_id), orders: 0, sales: 0 }; v.orders++; v.sales = r2(v.sales + o.total); });
    return Object.values(m);
  };
  D.posMoney = money;
  // GET /:id is registered before /current, /terminals, /web-till and /state: the later route wins, and these words are not ids.
  // GET /:id: the shift with its figures (the person on the POS is the owner or a manager: they see the drawer's figures).
  r('GET', '/api/shifts/:id', ({ params }) => {
    const s = byId(D.shifts, params.id); if (!s) return status(404, { error: 'Shift not found' });
    const m = money(s); const bm = byMethod(s.id); const orders = shiftOrders(s.id);
    return { ...s, cashier_name: name(s.cashier_id), float_transactions: floatsOf(s.id), order_count: orders.length, total_revenue: r2(orders.reduce((a, o) => a + o.total, 0)),
      by_method: bm, by_cashier: byCashier(s.id), cash_sales: m.cashSales, float_in: m.fin, float_out: m.fout, expected_cash_computed: r2(s.opening_float + m.cashSales + m.fin - m.fout),
      declare_methods: bm.filter((x) => x.method !== 'cash' && Math.round(x.amount * 100)).map((x) => x.method).sort(),
      expected_breakdown: { opening_float: s.opening_float, cash_sales: m.cashSales, cash_in: m.fin, cash_out: m.fout, cash_refunds: 0, expenses: m.exp, expected: m.expected,
        movements: floatsOf(s.id).map((f) => ({ kind: f.type === 'float_in' ? 'cash_in' : 'cash_out', amount: f.amount, reason: f.reason, at: f.created_at, by: name(f.cashier_id) })) } };
  });
  // GET /current: the web POS's drawer here (the demo cannot see the x-device-id the page sends, so the POS always works on
  // the branch's web drawer: the person's own, opened on the web).
  r('GET', '/api/shifts/current', ({ q }) => myWebDrawer(q.branch_id || 'br-1') || null);
  // GET /terminals: the branch's enrolled POS (user_devices) — { device_id, terminal_code, device_label }.
  r('GET', '/api/shifts/terminals', ({ q }) => D.devices.filter((d) => d.branch_id === q.branch_id).map((d) => ({ device_id: d.id, terminal_code: d.terminal_code, device_label: d.name })));
  // GET /terminals/open: the branch's open drawers by POS, who opened each and when (never an amount).
  r('GET', '/api/shifts/terminals/open', ({ q }) => openDrawers(q.branch_id).filter((s) => s.device_id).map((s) => ({ device_id: s.device_id,
    open_shift: { id: s.id, opened_at: s.opened_at, opened_by: s.opened_by || s.cashier_id, opened_by_name: name(s.opened_by || s.cashier_id) } })));
  // GET /web-till: the branch's web POS drawer — its name and whether it is open.
  r('GET', '/api/shifts/web-till', ({ q }) => {
    if (!q.branch_id) return status(400, { error: 'branch_id is required' });
    const s = myWebDrawer(q.branch_id);
    return { name: webTillName(q.branch_id), open_shift: s ? { id: s.id, opened_at: s.opened_at, opened_by: s.opened_by, opened_by_name: name(s.opened_by) } : null };
  });
  // GET /state?ids=: where the cloud says these drawers stand (the POS asks every 20 s).
  r('GET', '/api/shifts/state', ({ q }) => String(q.ids || '').split(',').map((id) => byId(D.shifts, id.trim())).filter(Boolean).map((s) => ({
    id: s.id, branch_id: s.branch_id, status: s.status, closed_at: s.closed_at, close_method: s.close_method || null, closed_by: s.closed_by || null,
    closing_float: s.closing_float, cash_variance: s.cash_variance, expected_cash: s.expected_cash, notes: s.notes, confirmed_at: s.confirmed_at,
    confirmed_by: s.confirmed_by, confirmed_methods: s.confirmed_methods || null, expected_methods: s.expected_methods || null, confirm_reasons: null, confirm_self: false,
    closed_by_name: s.closed_by ? name(s.closed_by) : null, confirmed_by_name: s.confirmed_by ? name(s.confirmed_by) : null })));
  // POST /open { branch_id, opening_float }: 201 the new shift row; 409 while this drawer is open.
  r('POST', '/api/shifts/open', ({ body }) => {
    const bid = body.branch_id; if (!bid) return status(400, { error: 'branch_id is required' });
    const open = myWebDrawer(bid);
    if (open) return status(409, { error: 'This terminal already has an open drawer session. Close it before opening a new one.', shiftId: open.id, terminal: null, openedAt: open.opened_at, openShiftCount: 1 });
    const { declared_methods, close_method, closed_by, ...row } = webShift(bid, D.me, nowIso(), Number(body.opening_float) || 0);
    return { __status: 201, json: { ...row, business_date: today } };
  });

  // POST /:id/close { closing_float, notes, declared_methods }: the counted drawer; a variance needs a note.
  r('POST', '/api/shifts/:id/close', ({ params, body }) => {
    const s = byId(D.shifts, params.id);
    if (!s || s.status !== 'open') return status(409, { error: 'This shift is already closed.' });
    const m = money(s); const counted = Number(body.closing_float); const variance = r2(counted - m.expected);
    if (Math.round(variance * 100) !== 0 && !(body.notes && String(body.notes).trim()))
      return status(400, { error: 'A note is required to close a shift with a cash variance', variance, expected_cash: m.expected });
    Object.assign(s, { status: 'closed', closed_at: nowIso(), closed_by: D.me.id, close_method: 'counted', closing_float: counted, expected_cash: m.expected,
      cash_variance: variance, notes: body.notes || null, declared_methods: { ...(body.declared_methods || {}), cash: counted }, updated_at: D.iso(D.now) });
    return { ...s, closed_with: [] };
  });
  // GET /:id/confirm-view: the cashier's declared figures, for the manager's confirm table.
  r('GET', '/api/shifts/:id/confirm-view', ({ params }) => { const s = byId(D.shifts, params.id); return { showCashier: true, declared: (s && s.declared_methods) || null }; });
  // POST /:id/confirm { confirmed_methods, confirm_reasons? }: the manager's count; the lines per method.
  r('POST', '/api/shifts/:id/confirm', ({ params, body }) => {
    const s = byId(D.shifts, params.id); if (!s) return status(404, { error: 'Shift not found' });
    const expected = { cash: s.expected_cash }; byMethod(s.id).forEach((x) => { if (x.method !== 'cash') expected[x.method] = x.amount; });
    const got = body.confirmed_methods || {};
    const lines = Object.keys({ ...expected, ...got }).map((method) => { const confirmed = got[method] != null ? Number(got[method]) : null; const exp = expected[method] ?? 0;
      const variance = confirmed == null ? null : r2(confirmed - exp);
      return { method, declared: s.declared_methods ? (s.declared_methods[method] ?? null) : null, expected: exp, confirmed, variance, mismatch: !!variance, reason: (body.confirm_reasons || {})[method] || null }; });
    Object.assign(s, { confirmed_by: D.me.id, confirmed_at: nowIso(), confirmed_methods: got, expected_methods: expected });
    return { ok: true, lines, confirmer_name: D.me.name, confirmed_at: s.confirmed_at, confirm_self: s.cashier_id === D.me.id };
  });
  // POST /:id/float { type, amount, reason }: a cash in / cash out row (float_transactions).
  r('POST', '/api/shifts/:id/float', ({ params, body }) => {
    const s = byId(D.shifts, params.id);
    if (!['float_in', 'float_out'].includes(body.type) || !(Number(body.amount) > 0)) return status(400, { error: 'type (float_in|float_out) and amount are required' });
    if (!s || s.status !== 'open') return status(404, { error: 'Open shift not found' });
    if (!String(body.reason || '').trim()) return status(400, { error: 'Say why the cash came in or went out (a reason) — e.g. "change from the bank".', code: 'REASON_REQUIRED' });
    const row = { id: `ft-${X.floats.length + 1}`, shift_id: s.id, branch_id: s.branch_id, cashier_id: D.me.id, type: body.type, amount: Number(body.amount),
      reason: String(body.reason).trim(), approved_by: body.type === 'float_out' ? D.me.id : null, approved_by_name: body.type === 'float_out' ? D.me.name : null, created_at: nowIso() };
    X.floats.push(row);
    return { __status: 201, json: row };
  });
  // POST /:id/expense { description, amount, expense_category_id, payment_method }: an expense paid from this drawer.
  r('POST', '/api/shifts/:id/expense', ({ params, body }) => {
    const s = byId(D.shifts, params.id);
    const description = String(body.description || '').trim(); const amount = Number(body.amount);
    if (!description) return status(400, { error: 'Say what the money was for (description).' });
    if (!(amount > 0)) return status(400, { error: 'Enter an amount greater than zero.' });
    if (!s || s.status !== 'open') return status(404, { error: 'Open shift not found' });
    const cid = body.expense_category_id || null;
    const cat = cid ? { id: cid, name: (D.expenses.find((e) => e.category_id === cid) || {}).category || cid.replace(/^ec-/, '').replace(/^./, (c) => c.toUpperCase()) } : null;
    const at = nowIso(); const method = body.payment_method || 'cash';
    const row = { id: 'ex' + (D.expenses.length + 100), business_id: D.BIZ, branch_id: s.branch_id, shift_id: s.id, category: cat ? cat.name : 'Other',
      category_id: cat ? cat.id : null, expense_category_id: cat ? cat.id : null, amount, description, note: description, payment_method: method, created_at: at,
      expense_date: today, cashier_name: D.me.name, recorded_by: D.me.id, approved_by_name: D.me.name };
    D.expenses.push(row);
    return { __status: 201, json: { id: row.id, description, amount, expense_date: today, expense_category_id: row.expense_category_id, created_at: at, payment_method: method, approved_by_name: D.me.name } };
  });

  // ── Sales (orders.ts) ──────────────────────────────────────────────────────────────────────────────────────────────────
  const shiftFor = (bid, sid) => (sid && byId(D.shifts, sid)) || myWebDrawer(bid) || null;
  const makeOrder = (body, st) => {
    const bid = body.branch_id || 'br-1'; const sh = shiftFor(bid, body.shift_id); const at = nowIso();
    const id = `o-pos-${X.seq}-${Math.floor(Math.random() * 1e6)}`;
    const items = (body.items || []).map((it, j) => {
      const p = it.product || {}; const prod = byId(D.products, p.id || it.product_id) || {};
      const qty = Number(it.quantity) || 1; const unit = Number(it.unitPrice ?? it.unit_price ?? prod.base_price) || 0;
      const vars = (it.selectedVariants || []).map((v) => v.name || v.option_name || '').filter(Boolean);
      return { id: `${id}-i${j}`, order_id: id, product_id: p.id || it.product_id, product_name: p.name || prod.name || 'Item', category_name: (p.categories && p.categories.name) || (prod.categories || {}).name || '',
        unit_price: unit, quantity: qty, subtotal: r2(it.lineTotal ?? unit * qty), notes: it.notes || null, variant_names: vars, created_at: at };
    });
    const total = r2(Number(body.total) || items.reduce((a, i) => a + i.subtotal, 0));
    return { id, business_id: D.BIZ, branch_id: bid, customer_id: body.customer_id || null, order_number: body.order_number || `${branch(bid).code}-W${200 + X.seq}`,
      order_type: body.order_type || (D.food ? 'takeaway' : 'retail'), table_number: body.table_number || null, customer_name: body.customer_name || null,
      customer_phone: body.customer_phone || null, status: st, subtotal: r2(Number(body.subtotal) || total), vat_amount: r2(Number(body.vat_amount) || total * 16 / 116),
      discount_amount: r2(Number(body.discount_amount) || 0), total, cashier_id: D.me.id, cashier_name: D.me.name, created_at: at, updated_at: at, sync_status: 'synced',
      shift_id: sh ? sh.id : null, device_id: null, till_name: sh ? sh.till_name : webTillName(bid), delivery_person: body.delivery_person || null,
      covers: body.covers || null, tip_amount: Number(body.tip_amount) || 0, void_reason: null, notes: body.notes || null, items, payments: [] };
  };
  const pay = (o, legs) => {
    o.payments = (legs || []).map((l, i) => ({ id: `${o.id}-p${i}`, order_id: o.id, business_id: D.BIZ, branch_id: o.branch_id, method: l.method, amount: r2(Number(l.amount) || 0),
      amount_tendered: Number(l.amount_tendered) || null, change_given: Number(l.change_given) || 0, reference: l.reference || null,
      status: l.method === 'mpesa' ? (l.status === 'completed' ? 'completed' : 'pending') : 'completed', created_at: o.created_at }));
    o.status = 'completed';
  };
  // POST / : a sale with its payments → 201 { orderId, orderNumber }. 400 without a shift (the cloud's "No shift is open").
  r('POST', '/api/orders', ({ body }) => {
    if (!body.branch_id || !(body.items || []).length || !(body.payments || []).length) return status(400, { error: 'Missing required fields: ' + ['branch_id', 'items', 'payments'].filter((k) => !(body[k] && (body[k].length ?? 1))).join(', ') });
    const o = makeOrder(body, 'completed'); pay(o, body.payments); D.orders.push(o);
    return { __status: 201, json: { orderId: o.id, orderNumber: o.order_number } };
  });
  // POST /open: sent to the kitchen, not paid yet → 201 { orderId, orderNumber, items: [{ id, product_id, quantity }] }.
  r('POST', '/api/orders/open', ({ body }) => {
    const o = makeOrder(body, 'open'); D.orders.push(o);
    return { __status: 201, json: { orderId: o.id, orderNumber: o.order_number, items: o.items.map((i) => ({ id: i.id, product_id: i.product_id, quantity: i.quantity })) } };
  });
  // POST /:id/pay { payments, discount_amount, tip_amount }: an open order paid → { orderId, orderNumber }.
  r('POST', '/api/orders/:id/pay', ({ params, body }) => {
    const o = byId(D.orders, params.id); if (!o) return status(404, { error: 'Order not found' });
    if (body.discount_amount) { o.discount_amount = r2(body.discount_amount); o.total = r2(o.subtotal - o.discount_amount); }
    if (body.tip_amount) o.tip_amount = Number(body.tip_amount);
    pay(o, body.payments);
    return { orderId: o.id, orderNumber: o.order_number };
  });
  r('POST', '/api/orders/:id/fire-course', () => ({ fired: 1 }));
  r('POST', '/api/orders/:id/move-table', ({ params, body }) => { const o = byId(D.orders, params.id); if (o) o.table_number = body.table_number || body.table || o.table_number; return { ok: true, table_number: o ? o.table_number : null }; });
  // etims.ts GET /order/:id: 204 until KRA signs the invoice — eTIMS is not on for the demo business.
  r('GET', '/api/etims/order/:id', () => status(204, null));
  r('POST', '/api/orders/:id/whatsapp-receipt', () => ({ status: 'skipped', error: null }));

  // ── M-Pesa (mpesa.ts): the prompt is set up for the branch; the customer "pays" it on their phone a moment later. ─────────
  r('GET', '/api/mpesa/config', () => ({ configured: true, type: 'till', shortcode: D.food ? '5123456' : '5234567', source: 'business', environment: 'production' }));
  const stk = (orderId, amount, phone) => {
    const id = `ws_CO_${Date.now()}${Object.keys(X.stk).length}`;
    X.stk[id] = { orderId, amount, phone, asks: 0, ref: 'SL' + (4813000 + Object.keys(X.stk).length * 731).toString(36).toUpperCase() + 'PX' };
    return { checkoutRequestId: id, merchantRequestId: 'demo-' + id.slice(-6), responseDescription: 'Success. Request accepted for processing' };
  };
  r('POST', '/api/mpesa/stk-push', ({ body }) => stk(body.order_id, body.amount, body.phone));
  r('POST', '/api/mpesa/stk-push-pos', ({ body }) => stk(null, body.amount, body.phone));
  // GET /status/:id: pending on the first ask (the customer types their PIN), then completed with the M-Pesa code;
  // the order's M-Pesa leg is then paid.
  r('GET', '/api/mpesa/status/:id', ({ params }) => {
    const p = X.stk[params.id]; if (!p) return status(404, { status: 'not_found', error: 'No pending payment found for this checkout ID' });
    if (++p.asks < 2) return { status: 'pending', amount: p.amount, phone: p.phone };
    const o = p.orderId && byId(D.orders, p.orderId);
    if (o) o.payments.forEach((x) => { if (x.method === 'mpesa' && x.status === 'pending') { x.status = 'completed'; x.reference = p.ref; x.mpesa_phone = p.phone; } });
    return { status: 'completed', mpesaRef: p.ref, amount: p.amount, phone: p.phone };
  });
  // C2B payments to the till number (MpesaReceivedList): none waiting.
  r('GET', '/api/payments/c2b/recent', () => ({ offered: false, payments: [] }));
};
