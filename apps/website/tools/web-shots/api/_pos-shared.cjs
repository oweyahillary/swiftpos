// The calls the web POS shares with the dashboard: the branch's printers and tables, payment methods, expense types, an
// open stock count, the order history (and an order, its void and refund) and the end-of-day (Z) report. Written from the
// real routes (printers.ts, tables.ts, payment-methods.ts, expenses.ts, stockTakes.ts, orders.ts, reports.ts GET /eod).
// This file is loaded first among the areas (its name sorts before theirs), so the area that owns one of these calls
// answers it when it has its own route; these keep the POS working until then, from the same D.
const { status, r2, byId } = require('./util.cjs');

module.exports = (r, D) => {
  const name = (id) => (D.users.find((u) => u.id === id) || {}).name || null;
  // printers.ts GET /: the branch's printers (branch_printers rows). The demo branch has none set up on the web.
  r('GET', '/api/printers', () => []);
  // tables.ts GET /?branch_id=: the branch's active tables, in order.
  r('GET', '/api/tables', ({ q }) => D.tables.filter((t) => !q.branch_id || t.branch_id === q.branch_id)
    .map((t) => ({ ...t, status: 'active', slot_type: 'dining', shape: 'rect', pos_x: null, pos_y: null })));
  // payment-methods.ts GET /: the business's own extra methods (id, name, code, is_active, sort_order) — none in the demo.
  r('GET', '/api/payment-methods', () => []);
  // expenses.ts GET /categories: [{ id, name, created_at }] by name.
  r('GET', '/api/expenses/categories', () => {
    const m = new Map(); D.expenses.forEach((e) => { if (e.category_id && !m.has(e.category_id)) m.set(e.category_id, e.category); });
    if (!m.has('ec-stationery')) m.set('ec-stationery', 'Stationery');
    return [...m].map(([id, n]) => ({ id, name: n, created_at: D.business.created_at })).sort((a, b) => a.name.localeCompare(b.name));
  });
  // stockTakes.ts GET /active: no count running at the branch.
  r('GET', '/api/stock-takes/active', () => null);

  // ── orders.ts GET /: the order history (newest first, paged) with the total of every page. ──────────────────────────────
  const pays = (o) => o.payments.map((p) => ({ method: p.method, amount: p.amount, status: p.status }));
  r('GET', '/api/orders', ({ q }) => {
    let o = D.inBranch(D.orders, q);
    if (q.status) o = o.filter((x) => x.status === q.status);
    if (q.date_from) o = o.filter((x) => x.created_at >= new Date(q.date_from.length === 10 ? q.date_from + 'T00:00:00' : q.date_from).toISOString());
    if (q.date_to) o = o.filter((x) => x.created_at <= new Date(q.date_to.length === 10 ? q.date_to + 'T23:59:59.999' : q.date_to).toISOString());
    if (q.search) o = o.filter((x) => x.order_number.toLowerCase().includes(String(q.search).toLowerCase()));
    if (q.order_type) o = o.filter((x) => x.order_type === q.order_type);
    if (q.method) o = o.filter((x) => x.payments.some((p) => p.method === String(q.method).toLowerCase()));
    o = o.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    const off = Number(q.offset || 0); const lim = Number(q.limit || 50);
    const page = o.slice(off, off + lim).map((x) => ({ id: x.id, order_number: x.order_number, order_type: x.order_type, status: x.status, subtotal: x.subtotal,
      vat_amount: x.vat_amount, discount_amount: x.discount_amount, loyalty_points_used: 0, total: x.total, created_at: x.created_at, branch_id: x.branch_id,
      customer_name: x.customer_name, device_id: x.device_id, cashier_id: x.cashier_id, delivery_person: x.delivery_person, delivery_fee: 0, delivery_free: false,
      tip_amount: x.tip_amount || 0, payments: pays(x) }));
    const done = o.filter((x) => x.status === 'completed');
    return { orders: page, total: o.length, own_only: false, history_methods: [], can_reprint: true,
      ...(q.with_totals === '1' ? { totals: { orders: done.length, sales: r2(done.reduce((a, x) => a + x.total - (x.refunded_amount || 0), 0)) } } : {}) };
  });
  // orders.ts GET /:id: the order with its items (order_items, their variants and modifiers) and payments.
  r('GET', '/api/orders/:id', ({ params }) => {
    const o = byId(D.orders, params.id); if (!o) return status(404, { error: 'Order not found' });
    const { items, ...rest } = o;
    return { ...rest, cashier_name: name(o.cashier_id), branch_name: (byId(D.branches, o.branch_id) || {}).name,
      order_items: items.map((i) => ({ ...i, order_item_variants: [], order_item_modifiers: [] })), payments: o.payments,
      ...(o.status === 'voided' ? { voided_by_name: name(o.voided_by), authorized_by_name: name(o.authorized_by) } : {}) };
  });
  // POST /:id/void { reason }: the sale is cancelled → { success, orderId }.
  r('POST', '/api/orders/:id/void', ({ params, body }) => {
    const o = byId(D.orders, params.id); if (!o) return status(404, { error: 'Order not found' });
    if (o.status === 'voided') return status(409, { error: 'This order is already voided' });
    Object.assign(o, { status: 'voided', void_reason: body.reason || null, voided_by: D.me.id, authorized_by: D.me.id, voided_at: D.iso(D.now) });
    return { success: true, orderId: o.id };
  });
  // POST /:id/refund { reason }: the whole sale given back; it stays on the books → { ok, orderNumber, refunded, byMethod, authorizedBy }.
  r('POST', '/api/orders/:id/refund', ({ params, body }) => {
    const o = byId(D.orders, params.id); if (!o) return status(404, { error: 'Order not found' });
    if (o.refunded_amount) return status(409, { error: 'This order has already been refunded' });
    Object.assign(o, { refunded_amount: o.total, refunded_at: D.iso(D.now), refund_reason: body.reason || null });
    o.payments.forEach((p) => { if (p.status === 'completed') p.status = 'refunded'; });
    return { ok: true, orderNumber: o.order_number, refunded: o.total, byMethod: o.payments.map((p) => ({ method: p.method, amount: p.amount })), authorizedBy: D.me.name };
  });

  // ── reports.ts GET /eod?from&to&branch_id[&shift_id]: the end-of-day (Z) report. ─────────────────────────────────────────
  r('GET', '/api/reports/eod', ({ q }) => {
    const from = q.from || D.ymd(D.now); const to = q.to || from;
    const inDay = (iso) => { const d = D.ymd(new Date(iso)); return d >= from && d <= to; };
    let o = D.inBranch(D.orders, q).filter((x) => ['completed', 'voided'].includes(x.status) && inDay(x.created_at));
    if (q.shift_id) o = o.filter((x) => x.shift_id === q.shift_id);
    if (q.cashier_id) o = o.filter((x) => x.cashier_id === q.cashier_id);
    o.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const done = o.filter((x) => x.status === 'completed'); const voided = o.filter((x) => x.status === 'voided');
    const totalRevenue = r2(done.reduce((a, x) => a + x.total, 0)); const totalVat = r2(done.reduce((a, x) => a + x.vat_amount, 0));
    const methods = {}; done.forEach((x) => x.payments.forEach((p) => { if (p.status === 'completed') methods[p.method] = r2((methods[p.method] || 0) + p.amount); }));
    const pm = new Map(); done.forEach((x) => x.items.forEach((i) => { const v = pm.get(i.product_name) || { qty: 0, revenue: 0 }; pm.set(i.product_name, { qty: v.qty + i.quantity, revenue: v.revenue + i.subtotal }); }));
    const topProducts = [...pm].map(([n, v]) => ({ name: n, qty: r2(v.qty), revenue: r2(v.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
    const ex = D.inBranch(D.expenses, q).filter((e) => inDay(e.created_at));
    const byCat = {}; ex.forEach((e) => { byCat[e.category || 'Uncategorised'] = (byCat[e.category || 'Uncategorised'] || 0) + e.amount; });
    const totalExpenses = r2(ex.reduce((a, e) => a + e.amount, 0)); const netRevenue = r2(totalRevenue - totalVat);
    const dayStart = new Date(from + 'T00:00:00').toISOString(); const dayEnd = new Date(to + 'T23:59:59.999').toISOString();
    let sh = D.inBranch(D.shifts, q).filter((s) => s.opened_at <= dayEnd && (s.status === 'open' || s.opened_at >= dayStart));
    if (q.shift_id) sh = sh.filter((s) => s.id === q.shift_id);
    const money = D.posMoney || ((s) => ({ cashSales: 0, fin: 0, fout: 0, expected: s.opening_float }));
    const shifts = sh.sort((a, b) => b.opened_at.localeCompare(a.opened_at)).map((s) => { const m = money(s);
      return { id: s.id, status: s.status, opening_float: s.opening_float, cash_sales: m.cashSales, float_in: m.fin, float_out: m.fout,
        closing_float: s.closing_float ?? null, expected_cash: s.status === 'closed' && s.expected_cash != null ? s.expected_cash : r2(s.opening_float + m.cashSales + m.fin - m.fout),
        cash_variance: s.cash_variance ?? null }; });
    return {
      period: { from: dayStart, to: dayEnd }, branchName: done[0] ? byId(D.branches, done[0].branch_id).name : '', cashierName: done[0] ? name(done[0].cashier_id) || 'Unknown' : 'Unknown',
      kitchenVoids: { summary: { count: 0, value: 0, cookedValue: 0 }, lines: [] },
      summary: { totalRevenue, netRevenue, totalOrders: done.length, totalDiscount: r2(done.reduce((a, x) => a + (x.discount_amount || 0), 0)), totalVat,
        voidedCount: voided.length, totalExpenses, netProfit: r2(netRevenue - totalExpenses) },
      paymentMethods: methods, topProducts, expenses: { total: totalExpenses, breakdown: Object.entries(byCat).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount) },
      shifts, orders: o.map(({ items, ...x }) => ({ ...x, branches: { name: byId(D.branches, x.branch_id).name } })),
    };
  });
};
