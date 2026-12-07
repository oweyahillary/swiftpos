// Money and reports: the owner's Orders (routes/orders.ts GET / and /:id, void, refund, table turnover), Expenses
// (expenses.ts), Approvals (changes.ts), Reports (reports.ts master, hourly, products-v2, voids, refunds, tax, staff,
// inventory, food-cost, splh; reports-monthly.ts; c2b.ts unmatched; mpesaStatement.ts), Analytics (analytics.ts), the
// Watch list (lossAlerts.ts) and POS & Days (tills-days.ts). Every figure is worked out from D's orders and shifts, so the
// Overview, Reports, Shift Reports and Analytics agree.
//
// The rules the cloud applies to the aggregates (lib/analyticsRules.ts, lib/lossAlertRules.ts, lib/monthlyPack.ts and
// @zaptill/core) are the web app's own code, bundled here once with esbuild from the checkout the web app runs from
// (WEB_APP_SRC, default ../../../../../../pos-train): the answers have exactly the shapes the screens read.
//
// The demo's story (D.ext.finance, built here from D): the closed shifts carry what the cashier declared and the manager
// counted per method (one drawer short yesterday at the main branch, one over at the second branch three days ago, and
// last night's drawer at the second branch still waiting for the manager's check); a few paid sales were voided by one
// cashier yesterday; three sales were refunded this week; the second branch has its own expenses; two changes made on a
// POS wait for the owner's approval; two M-Pesa payments to the Till number were not used by any sale today.
const path = require('path'); const fs = require('fs');
const { status, r2, byId } = require('./util.cjs');

let RULES = null;
function rules() {
  if (RULES) return RULES;
  const src = process.env.WEB_APP_SRC || path.resolve(__dirname, '../../../../../../pos-train');
  const lib = path.join(src, 'apps/server/src/lib').replace(/\\/g, '/');
  const esbuild = require(path.join(src, 'apps/dashboard/node_modules/esbuild'));
  const out = esbuild.buildSync({
    stdin: { resolveDir: src, loader: 'ts', contents: [
      `export * from '${lib}/analyticsRules.ts';`,
      `export { detectLossAlerts, topLoss, kindLabel, kindsFor, readLossSettings, cleanLossSettings, lossNeedsData, lossPrevDate, LOSS_DEFAULTS, LOSS_KINDS, LOSS_LIMITS, LOSS_TOP } from '${lib}/lossAlertRules.ts';`,
      `export { buildPack, monthDays } from '${lib}/monthlyPack.ts';`,
      `export { businessDateEAT, businessRangeEAT } from '@zaptill/core/businessDay';`,
      `export { describeChange } from '@zaptill/core/tillChanges';`,
    ].join('\n') },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', external: ['exceljs'],
    alias: { '@zaptill/core': path.join(src, 'packages/core/src').replace(/\\/g, '/') },
  });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
  RULES = m.exports;
  return RULES;
}

module.exports = (r, D) => {
  const X = D.ext.finance ||= {};
  const today = D.ymd(D.now);
  const userName = (id) => (D.users.find((u) => u.id === id) || {}).name || 'Unknown';
  const branchName = (id) => (byId(D.branches, id) || {}).name || '';
  const branchOf = (q) => { const b = q.branch_id || q.branch; return b && b !== 'all' && b !== 'mine' ? b : null; };
  const inB = (rows, q) => { const b = branchOf(q); return b ? rows.filter((x) => x.branch_id === b) : rows; };
  const dayOf = (iso) => D.ymd(new Date(iso));
  const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return D.ymd(new Date(y, m - 1, d + n, 12)); };
  // The UTC instants of a run of business dates (EAT), as getDateRange: none = today.
  const span = (from, to) => rules().businessRangeEAT(from || today, to || from || today, 0);
  const between = (iso, s) => iso >= s.start && iso <= s.end;
  const methodLabel = (m) => ({ cash: 'Cash', mpesa: 'M-Pesa', card: 'Card', glovo: 'Glovo', credit: 'On account' })[m] || (m.charAt(0).toUpperCase() + m.slice(1));
  const managerOf = (bid) => (bid === 'br-2' ? 'u-wl-manager' : 'u-manager');

  // ── The demo's story, once per page ──────────────────────────────────────────────────────────────────────────────────
  if (!X.ready) {
    X.ready = true;
    // A real M-Pesa code always has letters and digits (core mpesaStatement.ts reads one without a digit as no code);
    // the demo's are random letters, so a code with no digit gets one, the same way every time.
    D.orders.forEach((o) => o.payments.forEach((p) => { if (p.method === 'mpesa' && p.reference && !/\d/.test(p.reference)) p.reference = p.reference.slice(0, 1) + String(p.reference.length + p.reference.charCodeAt(1)).slice(-1) + p.reference.slice(2); }));
    const devById = Object.fromEntries(D.devices.map((d) => [d.id, d]));
    const ordersByShift = {};
    D.orders.forEach((o) => { (ordersByShift[o.shift_id] ||= []).push(o); });
    // Yesterday at the main branch: the second POS's cashier voided three paid sales (shown on the Watch list).
    const yd = addDays(today, -1);
    const yOrders = D.orders.filter((o) => o.branch_id === 'br-1' && o.status === 'completed' && dayOf(o.created_at) === yd && o.device_id === 'dev-br-1-2');
    [3, 9, 15].forEach((k, i) => { const o = yOrders[k]; if (!o) return;
      Object.assign(o, { status: 'voided', void_reason: ['Customer changed their mind', 'Wrong items ordered', 'Customer left without paying'][i] }); });
    D.orders.filter((o) => o.status === 'voided').forEach((o) => {
      const at = new Date(new Date(o.created_at).getTime() + 6 * 60000);
      Object.assign(o, { voided_by: o.cashier_id, voided_at: D.iso(at), authorized_by: managerOf(o.branch_id), voided_by_name: userName(o.cashier_id),
        authorized_by_name: userName(managerOf(o.branch_id)) });
    });
    // Three refunds this week (one today), approved by the branch manager.
    const refundAt = [[1, 'br-1', 'Dish sent back: too salty'], [2, 'br-1', 'Charged twice by mistake'], [4, 'br-2', 'Item out of date']];
    if (!D.food) refundAt[0][2] = 'Milk had gone sour';
    refundAt.forEach(([ago, bid, why], i) => {
      const day = addDays(today, -ago);
      const o = D.orders.filter((x) => x.branch_id === bid && x.status === 'completed' && dayOf(x.created_at) === day && x.total >= 300)[2 + i];
      if (!o) return;
      const line = o.items[o.items.length - 1];
      const amount = ago === 2 ? o.total : Math.min(o.total, line.subtotal);
      const at = new Date(Math.min(new Date(o.created_at).getTime() + 25 * 60000, +D.now - 20 * 60000));
      Object.assign(o, { refunded_amount: amount, refunded_at: D.iso(at), refund_reason: why, refunded_by: managerOf(bid), refund_authorized_by: managerOf(bid) });
    });
    // The closed shifts: per method what the POS recorded, what the cashier declared, what the manager counted.
    const story = {};
    const sy = D.shifts.find((s) => s.branch_id === 'br-1' && s.status === 'closed' && s.device_id === 'dev-br-1-2' && dayOf(s.opened_at) === yd);
    if (sy) story[sy.id] = { cash: -650, why: 'Short at the count — cashier says change was given twice' };
    const s3 = D.shifts.find((s) => s.branch_id === 'br-2' && s.status === 'closed' && dayOf(s.opened_at) === addDays(today, -3));
    if (s3) story[s3.id] = { cash: 120, why: 'Customer left change for a tip' };
    const sw = D.shifts.find((s) => s.branch_id === 'br-2' && s.status === 'closed' && dayOf(s.opened_at) === yd);
    if (sw) story[sw.id] = { awaiting: true };
    D.shifts.forEach((s) => {
      const dev = devById[s.device_id];
      s.terminal_code = dev ? dev.terminal_code : null;
      s.business_day_id = `day-${s.device_id}-${dayOf(s.opened_at)}`;
      if (s.status !== 'closed') return;
      const legs = {}; (ordersByShift[s.id] || []).filter((o) => o.status === 'completed').forEach((o) => o.payments.forEach((p) => { legs[p.method] = r2((legs[p.method] || 0) + p.amount); }));
      const cashSales = legs.cash || 0; delete legs.cash;
      const expected = { cash: r2(s.opening_float + cashSales), ...legs };
      const st = story[s.id] || {};
      const declared = { ...expected, cash: r2(expected.cash + (st.cash || 0)) };
      s.expected_cash = expected.cash; s.closing_float = declared.cash; s.cash_variance = r2(declared.cash - expected.cash);
      s.declared_methods = declared;
      s.close_method = 'counted'; s.closed_by = s.cashier_id;
      if (st.awaiting) { Object.assign(s, { expected_methods: null, confirmed_methods: null, confirmed_by: null, confirmed_at: null, confirm_self: false }); return; }
      s.expected_methods = expected; s.confirmed_methods = { ...declared }; s.confirm_self = false;
      s.confirmed_by = managerOf(s.branch_id);
      s.confirm_reasons = st.why ? { cash: st.why } : null;
      if (st.why) s.notes = st.why;
    });
    // Expenses at the second branch (the demo's are all the main branch's).
    X.expenses = [];
    const wl = D.food ? [['Supplies', 'Charcoal', 1800], ['Transport', 'Boda to the market', 400], ['Utilities', 'Water bill', 1200]]
      : [['Supplies', 'Carrier bags', 800], ['Transport', 'Delivery from the wholesaler', 1000], ['Utilities', 'KPLC tokens', 1500]];
    for (let day = 27, k = 0; day >= 0; day -= 4, k++) {
      const [cat, note, amt] = wl[k % wl.length];
      X.expenses.push({ id: 'exw' + (k + 1), business_id: D.BIZ, branch_id: 'br-2', category: cat, category_id: 'ec-' + cat.toLowerCase(), amount: amt, description: note,
        payment_method: k % 2 ? 'mpesa' : 'cash', created_at: D.iso(D.at(day, 11, 10)), recorded_by: 'u-wl-manager' });
    }
    X.categories = ['Supplies', 'Transport', 'Repairs', 'Utilities', 'Rent', 'Salaries'].map((name) => ({ id: 'ec-' + name.toLowerCase(), name, created_at: D.business.created_at }));
    D.expenseCategories = X.categories;
    // Two changes made on a POS that differ from the cloud, for the owner to decide.
    const p1 = D.products[D.food ? 12 : 1]; const c1 = D.categories[D.food ? 3 : 5];
    X.changes = [
      { id: 'chg-1', entity: 'product', entity_id: p1.id, op: 'update', base: { name: p1.name, base_price: p1.base_price - 20 },
        proposed: { name: p1.name, base_price: p1.base_price + 30 }, cloud_value: { name: p1.name, base_price: p1.base_price },
        status: 'awaiting', message: null, canonical_id: null, made_by_name: userName('u-manager'), made_at: D.iso(D.at(0, 9, 40)), device_id: 'dev-br-1-1', branch_id: 'br-1',
        received_at: D.iso(D.at(0, 9, 41)), decided_by_name: null, decided_at: null },
      { id: 'chg-2', entity: 'category', entity_id: c1.id, op: 'update', base: { name: c1.name, color: c1.color || '#3C91E6' },
        proposed: { name: D.food ? 'Cold Drinks' : 'Soft Drinks', color: c1.color || '#3C91E6' }, cloud_value: { name: c1.name, color: c1.color || '#3C91E6' },
        status: 'awaiting', message: null, canonical_id: null, made_by_name: userName('u-wl-manager'), made_at: D.iso(D.at(1, 18, 5)), device_id: 'dev-br-2-1', branch_id: 'br-2',
        received_at: D.iso(D.at(1, 18, 6)), decided_by_name: null, decided_at: null },
    ];
    // M-Pesa payments to the main branch's Till number that no sale used (today).
    X.c2b = [
      { trans_id: 'SLB7K2Q9XA', amount: D.food ? 850 : 430, first_name: 'BRIAN', phone_masked: '0722***418', bill_ref: null, paid_at: D.iso(D.at(0, 13, 12)), status: 'waiting', held_by: null, held_at: null, branch_id: 'br-1' },
      { trans_id: 'SLB4M8T1PE', amount: D.food ? 300 : 185, first_name: 'FAITH', phone_masked: '0711***902', bill_ref: null, paid_at: D.iso(D.at(0, 15, 47)), status: 'waiting', held_by: null, held_at: null, branch_id: 'br-1' },
    ];
    // The money movements the managers recorded for the monthly books (migration 130).
    X.movements = [];
    const m0 = today.slice(0, 7) + '-01';
    D.branches.forEach((b, i) => {
      X.movements.push({ id: `mm-${b.id}-1`, branch_id: b.id, movement_date: m0, method: 'cash', kind: 'opening', amount: i ? 8000 : 15000, note: 'Cash in the office at the start of the month', recorded_by_name: userName(managerOf(b.id)), created_at: D.iso(D.at(5, 9, 0)) });
      X.movements.push({ id: `mm-${b.id}-2`, branch_id: b.id, movement_date: m0, method: 'mpesa', kind: 'opening', amount: i ? 12000 : 26000, note: 'Till number balance', recorded_by_name: userName(managerOf(b.id)), created_at: D.iso(D.at(5, 9, 1)) });
    });
    // What each cashier is paid an hour (users.hourly_rate) — the SPLH & Labour report.
    X.rates = { 'u-cashier': 150, 'u-cashier2': 140, 'u-wl-cashier': 140 };
  }
  const allExpenses = () => [...D.expenses, ...X.expenses];
  const expDate = (e) => e.expense_date || dayOf(e.created_at);
  const expCat = (e) => X.categories.find((c) => c.id === (e.expense_category_id || e.category_id)) || X.categories.find((c) => c.name === e.category) || null;

  // ── Orders (orders.ts) ───────────────────────────────────────────────────────────────────────────────────────────────
  const listRow = (o) => ({ id: o.id, order_number: o.order_number, order_type: o.order_type, status: o.status, subtotal: o.subtotal, vat_amount: o.vat_amount,
    discount_amount: o.discount_amount, loyalty_points_used: 0, total: o.total, created_at: o.created_at, branch_id: o.branch_id, customer_name: o.customer_name,
    device_id: o.device_id, cashier_id: o.cashier_id, delivery_person: o.delivery_person, delivery_fee: 0, delivery_free: false, tip_amount: o.tip_amount || 0,
    payments: o.payments.map((p) => ({ method: p.method, amount: p.amount, status: o.refunded_at && o.refunded_amount >= o.total ? 'refunded' : p.status })) });
  r('GET', '/api/orders', ({ q }) => {
    let rows = inB(D.orders, q).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (q.status) rows = rows.filter((o) => o.status === q.status);
    if (q.date_from) rows = rows.filter((o) => o.created_at >= q.date_from);
    if (q.date_to) rows = rows.filter((o) => o.created_at <= q.date_to);
    if (q.search) rows = rows.filter((o) => o.order_number.toLowerCase().includes(String(q.search).toLowerCase()));
    if (q.order_type) rows = rows.filter((o) => o.order_type === q.order_type);
    if (q.method) rows = rows.filter((o) => o.payments.some((p) => p.method === String(q.method).toLowerCase()));
    const off = Number(q.offset || 0); const lim = Number(q.limit || 50);
    const out = { orders: rows.slice(off, off + lim).map(listRow), total: rows.length, own_only: false, history_methods: [], can_reprint: true };
    if (q.with_totals === '1') {
      const done = rows.filter((o) => o.status === 'completed');
      out.totals = { orders: done.length, sales: r2(done.reduce((a, o) => a + o.total - (o.refunded_amount || 0), 0)) };
    }
    return out;
  });
  const detail = (o) => ({ ...o, items: undefined, cashier_name: userName(o.cashier_id), notes: o.notes || null, ctl_amount: ctlOf(o), offers: [], delivery_fee: 0, delivery_free: false,
    refunded_amount: o.refunded_amount || 0, branch_name: branchName(o.branch_id),
    order_items: o.items.map((it) => ({ ...it, notes: it.notes || null, order_item_variants: [], order_item_modifiers: [] })), payments: o.payments });
  r('GET', '/api/orders/:id', ({ params }) => { const o = byId(D.orders, params.id); return o ? detail(o) : status(404, { error: 'Order not found' }); });
  const reverse = (kind) => ({ params, body }) => {
    const o = byId(D.orders, params.id); if (!o) return status(404, { error: 'Order not found' });
    const reason = String(body.reason || '').trim();
    if (!reason) return status(400, { error: `A reason is required to ${kind} an order` });
    if (kind === 'void') {
      if (o.status === 'voided') return status(400, { error: 'That order is already voided' });
      Object.assign(o, { status: 'voided', void_reason: reason, voided_at: D.iso(D.now), voided_by: D.me.id, authorized_by: D.me.id, voided_by_name: D.me.name, updated_at: D.iso(D.now) });
      return { success: true, orderId: o.id };
    }
    if (o.status === 'voided') return status(400, { error: 'That order was voided — there is nothing to refund' });
    if (o.refunded_at) return status(400, { error: 'That order has already been refunded', code: 'ALREADY_REFUNDED' });
    Object.assign(o, { refunded_amount: o.total, refunded_at: D.iso(D.now), refund_reason: reason, refunded_by: D.me.id, refund_authorized_by: D.me.id, updated_at: D.iso(D.now) });
    return { success: true, orderId: o.id, refunded_amount: o.total, refund_reason: reason };
  };
  r('POST', '/api/orders/:id/void', reverse('void'));
  r('POST', '/api/orders/:id/refund', reverse('refund'));

  // Table turnover (orders.ts GET /turnover and /turnover/report): one branch at a time. The tables seated now are the
  // demo's occupied ones; the report times each completed dine-in sale from when its table was seated.
  r('GET', '/api/orders/turnover', ({ q }) => {
    const bid = branchOf(q); if (!bid) return status(400, { error: 'branch_id is required' });
    const seated = D.tables.filter((t) => t.status === 'occupied' && t.branch_id === bid);
    const mins = [104, 38, 66, 21];
    return { threshold_minutes: 90, tables: seated.map((t, i) => ({ order_id: `o-open-${t.id}`, table_number: t.name, covers: 2 + (i % 3), seated_at: D.iso(new Date(+D.now - mins[i % 4] * 60000)),
      minutes_seated: mins[i % 4], over: mins[i % 4] >= 90 })).sort((a, b) => b.minutes_seated - a.minutes_seated) };
  });
  r('GET', '/api/orders/turnover/report', ({ q }) => {
    const bid = branchOf(q); if (!bid) return status(400, { error: 'branch_id is required' });
    const agg = {};
    D.orders.filter((o) => o.branch_id === bid && o.order_type === 'dine_in' && o.status === 'completed' && o.table_number
      && (!q.from || o.created_at >= q.from) && (!q.to || o.created_at <= q.to)).forEach((o) => {
      const n = Number(o.order_number.slice(-3)); const mins = 28 + (n * 37) % 55 + (o.covers || 1) * 4;
      const a = agg[o.table_number] ||= { total: 0, count: 0 }; a.total += mins; a.count++;
    });
    return { tables: Object.entries(agg).map(([table_number, v]) => ({ table_number, covers_served: v.count, avg_minutes: Math.round(v.total / v.count) }))
      .sort((a, b) => b.avg_minutes - a.avg_minutes) };
  });

  // ── Shifts list (shifts.ts GET /): the confirmation columns, the POS's name, expected cash now for an open drawer ───────
  const cashSalesOf = (s) => D.orders.filter((o) => o.shift_id === s.id && o.status === 'completed')
    .reduce((a, o) => a + o.payments.filter((p) => p.method === 'cash').reduce((b, p) => b + p.amount, 0), 0);
  const floatsOf = (s) => ((D.ext.pos && D.ext.pos.floats) || []).filter((f) => f.shift_id === s.id);
  const cashExpOf = (s) => D.expenses.filter((e) => e.shift_id === s.id && (e.payment_method || 'cash') === 'cash').reduce((a, e) => a + e.amount, 0);
  const partsOf = (s) => {
    const fin = floatsOf(s).filter((f) => f.type === 'float_in').reduce((a, f) => a + f.amount, 0);
    const fout = floatsOf(s).filter((f) => f.type === 'float_out').reduce((a, f) => a + f.amount, 0);
    const cs = r2(cashSalesOf(s)); const ex = r2(cashExpOf(s));
    return { opening_float: r2(s.opening_float), cash_sales: cs, cash_in: r2(fin), cash_out: r2(fout), expenses: ex, expected: r2(s.opening_float + cs + fin - fout - ex) };
  };
  D.expectedCash = (s) => partsOf(s).expected;
  const devSeen = (id) => { const d = D.devices.find((x) => x.id === id); return d ? d.last_seen_at : null; };
  const shiftRow = (s) => ({ ...s, terminal_code: s.terminal_code ?? null, till_last_sync_at: s.device_id ? devSeen(s.device_id) : null, till_retired: false,
    cashier_name: userName(s.cashier_id), confirmer_name: s.confirmed_by ? userName(s.confirmed_by) : null,
    awaiting_confirmation: s.status !== 'open' && s.declared_methods != null && s.confirmed_at == null,
    expected_cash_live: s.status === 'open' ? partsOf(s).expected : null, ...(s.status === 'open' ? { expected_cash_parts: partsOf(s) } : {}) });
  r('GET', '/api/shifts', ({ q }) => {
    let s = inB(D.shifts, q).slice().sort((a, b) => b.opened_at.localeCompare(a.opened_at));
    if (q.status) s = s.filter((x) => x.status === q.status);
    if (q.from) s = s.filter((x) => x.opened_at >= q.from);
    if (q.to) s = s.filter((x) => x.opened_at <= q.to);
    return s.slice(0, Math.min(Number(q.limit || 50), 200)).map(shiftRow);
  });
  // Force-close (shifts.ts POST /:id/force-close): closed uncounted.
  r('POST', '/api/shifts/:id/force-close', ({ params, body }) => {
    const s = byId(D.shifts, params.id); if (!s || s.status !== 'open') return status(409, { error: 'This shift is already closed.' });
    if (!String(body.reason || '').trim()) return status(400, { error: 'A reason is required' });
    Object.assign(s, { status: 'closed_unreconciled', close_method: 'forced', closed_at: D.iso(D.now), closed_by: D.me.id, expected_cash: partsOf(s).expected,
      closing_float: null, cash_variance: null, notes: `Force-closed by manager: ${String(body.reason).trim()}` });
    return { ...s };
  });

  // ── POS & Days (tills-days.ts, lib/tillsDays.ts tillsOverview) ─────────────────────────────────────────────────────────
  X.closedDays ||= {};
  r('GET', '/api/tills-days/overview', ({ q }) => {
    const bid = branchOf(q);
    const brs = D.branches.filter((b) => !bid || b.id === bid).map((b) => ({ id: b.id, name: b.name }));
    const tills = D.devices.filter((d) => !bid || d.branch_id === bid).map((d) => {
      const open = D.shifts.filter((s) => s.device_id === d.id && s.status === 'open');
      const aw = D.shifts.filter((s) => s.device_id === d.id && s.status === 'closed' && s.declared_methods && !s.confirmed_at);
      const dayKey = `${d.id}|${today}`;
      return { device_id: d.id, label: `${d.terminal_code} — ${d.name}`, terminal_code: d.terminal_code, device_label: d.name, device_role: 'till',
        branch_id: d.branch_id, branch_name: branchName(d.branch_id), app_version: d.app_version, last_sync_at: d.last_seen_at,
        silent: false, long_silent: false, retired: false, on_fleet: true, may_abandon: false,
        open_days: X.closedDays[dayKey] ? [] : [{ id: `day-${d.id}-${today}`, business_date: today, opened_at: D.iso(D.at(0, 7, 0)) }],
        open_drawers: open.map((s) => ({ id: s.id, cashier_name: userName(s.cashier_id), opened_at: s.opened_at, opening_float: s.opening_float, expected_cash: partsOf(s).expected, business_day_id: s.business_day_id })),
        awaiting: aw.map((s) => ({ id: s.id, cashier_name: userName(s.cashier_id), closed_at: s.closed_at, business_day_id: s.business_day_id })),
        pending: [] };
    }).sort((a, b) => a.branch_name.localeCompare(b.branch_name) || a.label.localeCompare(b.label));
    return { branches: brs, tills, abandon_after_hours: 24, silent_after_minutes: 15, generated_at: D.iso(D.now), may: { close_day: true, force_close: true }, sees_figures: true };
  });
  r('POST', '/api/tills-days/close-drawer', ({ body }) => {
    const s = byId(D.shifts, body.shift_id); if (!s || s.status !== 'open') return status(409, { error: 'That drawer is already closed.' });
    if (!String(body.reason || '').trim()) return status(400, { error: 'Give a reason.' });
    const counted = body.counted_cash === null || body.counted_cash === undefined || body.counted_cash === '' ? null : Number(body.counted_cash);
    const exp = partsOf(s).expected;
    Object.assign(s, counted === null
      ? { status: 'closed_unreconciled', close_method: 'forced', closing_float: null, cash_variance: null }
      : { status: 'closed', close_method: 'counted', closing_float: counted, cash_variance: r2(counted - exp), declared_methods: { cash: counted } },
    { closed_at: D.iso(D.now), closed_by: D.me.id, expected_cash: exp, notes: String(body.reason).trim() });
    return { ok: true, till: s.terminal_code, cashier: userName(s.cashier_id), shift: { ...s }, counted: counted !== null };
  });
  r('POST', '/api/tills-days/close-day', ({ body }) => {
    const d = D.devices.find((x) => x.id === body.device_id); if (!d) return status(404, { error: 'That POS is not one of this business’s.' });
    if (!String(body.reason || '').trim()) return status(400, { error: 'Give a reason.' });
    const open = D.shifts.filter((s) => s.device_id === d.id && s.status === 'open');
    if (open.length && body.force_drawers !== true) return status(409, { error: `${d.terminal_code} still has ${open.length} drawer${open.length === 1 ? '' : 's'} open — close them first, or tick to close them with the day.`, code: 'DRAWERS_OPEN' });
    open.forEach((s) => Object.assign(s, { status: 'closed_unreconciled', close_method: 'forced', closed_at: D.iso(D.now), closed_by: D.me.id, expected_cash: partsOf(s).expected }));
    X.closedDays[`${d.id}|${body.business_date || today}`] = true;
    return { ok: true, till: d.terminal_code, business_date: body.business_date || today, closed_drawers: open.length, cloud_closed: true };
  });

  // ── Expenses (expenses.ts) ───────────────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/expenses/categories', () => X.categories.slice().sort((a, b) => a.name.localeCompare(b.name)));
  r('POST', '/api/expenses/categories', ({ body }) => {
    if (!String(body.name || '').trim()) return status(400, { error: 'name is required' });
    const c = { id: 'ec-new-' + (X.categories.length + 1), business_id: D.BIZ, name: String(body.name).trim(), created_at: D.iso(D.now) };
    X.categories.push(c); return { __status: 201, json: c };
  });
  r('PATCH', '/api/expenses/categories/:id', ({ params, body }) => { const c = byId(X.categories, params.id); if (!c) return status(404, { error: 'Category not found' }); c.name = String(body.name || c.name).trim(); return c; });
  r('DELETE', '/api/expenses/categories/:id', ({ params }) => {
    const n = allExpenses().filter((e) => (expCat(e) || {}).id === params.id).length;
    if (n) return status(409, { error: `Cannot delete — ${n} expense(s) use this category. Re-categorise them first.` });
    X.categories = X.categories.filter((c) => c.id !== params.id); D.expenseCategories = X.categories; return { __status: 204, json: null };
  });
  const expRow = (e) => { const c = expCat(e); return { id: e.id, description: e.description || e.note, amount: Number(e.amount), expense_date: expDate(e), receipt_url: e.receipt_url || null,
    created_at: e.created_at, branch_id: e.branch_id, branch_name: branchName(e.branch_id), expense_category_id: c ? c.id : null, category_name: c ? c.name : null,
    paid_by: e.paid_by || null, paid_by_name: e.paid_by ? userName(e.paid_by) : null, recorded_by: e.recorded_by || null, recorded_by_name: e.recorded_by ? userName(e.recorded_by) : null,
    payment_method: e.payment_method || 'cash', approved_by_name: e.approved_by_name || null }; };
  r('GET', '/api/expenses', ({ q }) => {
    const from = q.from || today; const to = q.to || today;
    let rows = inB(allExpenses(), q).filter((e) => expDate(e) >= from && expDate(e) <= to);
    if (q.category_id) rows = rows.filter((e) => (expCat(e) || {}).id === q.category_id);
    const expenses = rows.map(expRow).sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at));
    return { expenses, total: r2(expenses.reduce((a, e) => a + e.amount, 0)) };
  });
  r('GET', '/api/expenses/summary', ({ q }) => {
    const by = {}; let total = 0;
    inB(allExpenses(), q).filter((e) => (!q.from || expDate(e) >= q.from) && (!q.to || expDate(e) <= q.to)).forEach((e) => {
      const c = (expCat(e) || {}).name || 'Uncategorised'; by[c] = (by[c] || 0) + e.amount; total += e.amount; });
    return { total, breakdown: Object.entries(by).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount) };
  });
  r('POST', '/api/expenses', ({ body }) => {
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (!String(body.description || '').trim()) return status(400, { error: 'description is required' });
    if (!(Number(body.amount) > 0)) return status(400, { error: 'amount must be positive' });
    const e = { id: 'exn' + (X.expenses.length + 1), business_id: D.BIZ, branch_id: body.branch_id, expense_category_id: body.expense_category_id || null,
      description: String(body.description).trim(), amount: Number(body.amount), paid_by: body.paid_by || null, recorded_by: D.me.id, receipt_url: body.receipt_url || null,
      expense_date: body.expense_date || today, payment_method: body.payment_method || 'cash', created_at: D.iso(D.now) };
    X.expenses.push(e);
    const row = expRow(e);
    return { __status: 201, json: { ...row, branches: { name: row.branch_name }, expense_categories: row.category_name ? { name: row.category_name } : null } };
  });
  r('PATCH', '/api/expenses/:id', ({ params, body }) => {
    const e = byId(allExpenses(), params.id); if (!e) return status(404, { error: 'Expense not found' });
    ['description', 'amount', 'paid_by', 'receipt_url', 'expense_date', 'payment_method'].forEach((k) => { if (body[k] !== undefined) e[k] = k === 'amount' ? Number(body[k]) : body[k]; });
    if (body.expense_category_id !== undefined) { e.expense_category_id = body.expense_category_id || null; e.category_id = e.expense_category_id; e.category = null; }
    return expRow(e);
  });
  r('DELETE', '/api/expenses/:id', ({ params }) => {
    const i = X.expenses.findIndex((e) => e.id === params.id);
    if (i >= 0) X.expenses.splice(i, 1); else { const j = D.expenses.findIndex((e) => e.id === params.id); if (j < 0) return status(404, { error: 'Expense not found' }); D.expenses.splice(j, 1); }
    return { __status: 204, json: null };
  });

  // Help's "Call for help" (business.ts GET /support): no technician named for the demo business — ZapTill support's own.
  r('GET', '/api/business/support', () => ({ support: null, businessType: D.business.type }));

  // ── Approvals (changes.ts) ───────────────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/changes/count', () => ({ count: X.changes.filter((c) => c.status === 'awaiting').length }));
  r('GET', '/api/changes', ({ q }) => X.changes.filter((c) => c.status === (q.status || 'awaiting'))
    .map((c) => ({ ...c, summary: rules().describeChange({ entity: c.entity, op: c.op, data: c.proposed || {} }, (c.proposed || {}).name || (c.cloud_value || {}).name) })));
  r('POST', '/api/changes/:id/decide', ({ params, body }) => {
    const c = byId(X.changes, params.id); if (!c) return status(404, { error: 'not found' });
    if (typeof body.approve !== 'boolean') return status(400, { error: 'approve must be true or false' });
    if (c.status !== 'awaiting') return status(409, { error: 'already decided' });
    Object.assign(c, { status: body.approve ? 'approved' : 'rejected', decided_by_name: D.me.name, decided_at: D.iso(D.now) });
    if (body.approve) { const rows = c.entity === 'product' ? D.products : D.categories; const t = byId(rows, c.entity_id); if (t) Object.assign(t, c.proposed); }
    return { ok: true, status: c.status };
  });

  // ── Reports (reports.ts) ─────────────────────────────────────────────────────────────────────────────────────────────
  // orders.ctl_amount: the catering levy a business registered for it pays (businesses.ctl_rate; the demo restaurant's 2%).
  const ctlOf = (o) => (D.business.ctl_rate ? r2(o.total * D.business.ctl_rate / (100 + D.business.vat_rate + D.business.ctl_rate)) : 0);
  const orderTax = (o) => { const gross = o.total; const refunded = Math.min(Math.max(o.refunded_amount || 0, 0), gross); const keep = gross > 0 ? (gross - refunded) / gross : 1;
    const vat = o.vat_amount * keep; const ctl = ctlOf(o) * keep; const net = gross - refunded; return { gross, refunded, net, vat, ctl, netOfTax: net - vat - ctl, wasRefunded: !!o.refunded_at || refunded > 0 }; };
  const sumTax = (os) => os.reduce((a, o) => { const f = orderTax(o); a.gross += f.gross; a.refunded += f.refunded; a.net += f.net; a.vat += f.vat; a.ctl += f.ctl; a.netOfTax += f.netOfTax; a.count++; if (f.wasRefunded) a.refundedCount++; return a; },
    { gross: 0, refunded: 0, net: 0, vat: 0, ctl: 0, netOfTax: 0, count: 0, refundedCount: 0 });
  const ordersIn = (q, st = ['completed']) => { const s = span(q.from, q.to); return inB(D.orders, q).filter((o) => st.includes(o.status) && between(o.created_at, s)); };
  const period = (q) => { const s = span(q.from, q.to); return { from: s.start, to: s.end }; };
  const chMap = { retail: 'counter', dine_in: 'counter', takeaway: 'takeaway', delivery: 'delivery', aggregator: 'aggregator' };
  const expensesIn = (q) => { const s = span(q.from, q.to); const a = s.start.slice(0, 10), b = s.end.slice(0, 10);
    return inB(allExpenses(), q).filter((e) => expDate(e) >= a && expDate(e) <= b); };

  r('GET', '/api/reports/master', ({ q }) => {
    const all = ordersIn(q, ['completed', 'voided']); const done = all.filter((o) => o.status === 'completed'); const voided = all.filter((o) => o.status === 'voided');
    const agg = sumTax(done); const totalRevenue = done.reduce((a, o) => a + o.total, 0);
    const channels = { counter: 0, takeaway: 0, delivery: 0, aggregator: 0, other: 0 };
    done.forEach((o) => { channels[chMap[o.order_type] || 'other'] += o.total; });
    const pays = {}; done.forEach((o) => o.payments.forEach((p) => { if (p.status === 'completed') pays[p.method] = (pays[p.method] || 0) + p.amount; }));
    const cats = {}; done.forEach((o) => o.items.forEach((it) => { const c = it.category_name || 'Uncategorised';
      const v = cats[c] ||= { category: c, superCategory: c.toUpperCase(), qty: 0, netSales: 0 }; v.qty += it.quantity; v.netSales += it.subtotal; }));
    const exps = expensesIn(q); const totalExpenses = exps.reduce((a, e) => a + e.amount, 0);
    const byCat = {}; exps.forEach((e) => { const c = (expCat(e) || {}).name || 'Uncategorised'; byCat[c] = (byCat[c] || 0) + e.amount; });
    return {
      period: period(q), branchName: done[0] ? branchName(done[0].branch_id) : '',
      summary: { totalSale: agg.net, totalVat: agg.vat, totalCtl: agg.ctl, totalDiscount: done.reduce((a, o) => a + o.discount_amount, 0), netSales: agg.netOfTax, totalRevenue,
        totalOrders: done.length, voidedCount: voided.length, voidedValue: voided.reduce((a, o) => a + o.total, 0), avgOrderValue: done.length ? totalRevenue / done.length : 0,
        totalExpenses, netProfit: agg.netOfTax - totalExpenses, totalDeliveryFees: 0, totalTips: 0, totalCollected: agg.net },
      channels: Object.entries(channels).map(([channel, amount]) => ({ channel, amount, pct: totalRevenue > 0 ? amount / totalRevenue * 100 : 0 })),
      payments: Object.entries(pays).map(([method, amount]) => ({ method, amount })),
      categoryBreakdown: Object.values(cats).sort((a, b) => b.netSales - a.netSales),
      expenses: { total: totalExpenses, breakdown: Object.entries(byCat).map(([category, amount]) => ({ category, amount })) },
    };
  });

  r('GET', '/api/reports/hourly', ({ q }) => {
    const hour = Array.from({ length: 24 }, () => ({ revenue: 0, orders: 0 })); const dow = Array.from({ length: 7 }, () => ({ revenue: 0, orders: 0 })); const daily = {};
    ordersIn(q).forEach((o) => { const t = new Date(o.created_at); hour[t.getHours()].revenue += o.total; hour[t.getHours()].orders++; dow[t.getDay()].revenue += o.total; dow[t.getDay()].orders++;
      const d = o.created_at.slice(0, 10); const v = daily[d] ||= { revenue: 0, orders: 0 }; v.revenue += o.total; v.orders++; });
    const hourly = hour.map((v, h) => ({ hour: h, label: `${String(h).padStart(2, '0')}:00`, ...v, avgOrderValue: v.orders ? v.revenue / v.orders : 0 }));
    const peak = hourly.reduce((b, h) => (h.revenue > b.revenue ? h : b), hourly[0]);
    return { period: period(q), hourly, dayOfWeek: dow.map((v, d) => ({ day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d], dayIndex: d, ...v })),
      dailySeries: Object.entries(daily).map(([date, v]) => ({ date, ...v })), peakHour: peak ? peak.hour : null, peakRevenue: peak ? peak.revenue : 0 };
  });

  const itemMix = (os) => { const m = {}; os.forEach((o) => o.items.forEach((it) => { const v = m[it.product_id] ||= { name: it.product_name, category: it.category_name || '', qty: 0, revenue: 0 };
    v.qty += it.quantity; v.revenue += it.subtotal; })); return m; };
  r('GET', '/api/reports/products-v2', ({ q }) => {
    const m = itemMix(ordersIn(q)); const totalRevenue = Object.values(m).reduce((a, v) => a + v.revenue, 0);
    if (!totalRevenue) return { products: [], totalRevenue: 0 };
    const products = Object.entries(m).map(([id, v]) => { const p = byId(D.products, id); const cost = p ? p.cost_price : null; const tc = cost != null ? cost * v.qty : null;
      return { product_id: id, ...v, qty: r2(v.qty), contribution_pct: v.revenue / totalRevenue * 100, cost_price: cost, total_cost: tc, gross_margin_pct: tc != null ? (v.revenue - tc) / v.revenue * 100 : null }; })
      .sort((a, b) => b.revenue - a.revenue);
    return { products, totalRevenue };
  });

  const voidRows = (q) => ordersIn(q, ['voided']).filter((o) => !q.cashier_id || o.cashier_id === q.cashier_id || o.voided_by === q.cashier_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const byStaff = (rows, val) => { const m = {}; rows.forEach((o) => { const v = m[o.cashier_id] ||= { name: userName(o.cashier_id), count: 0, value: 0 }; v.count++; v.value += val(o); });
    return Object.entries(m).map(([cashier_id, v]) => ({ cashier_id, ...v })).sort((a, b) => b.value - a.value); };
  r('GET', '/api/reports/voids', ({ q }) => {
    const v = voidRows(q).map((o) => ({ id: o.id, order_number: o.order_number, order_type: o.order_type, total: o.total, discount_amount: o.discount_amount, void_reason: o.void_reason,
      cashier_id: o.cashier_id, voided_at: o.voided_at, authorized_by: o.authorized_by, created_at: o.created_at, branch_id: o.branch_id, branches: { name: branchName(o.branch_id) },
      order_items: o.items.map((it) => ({ product_name: it.product_name, quantity: it.quantity, subtotal: it.subtotal })),
      cashier_name: userName(o.cashier_id), authorized_by_name: o.authorized_by ? userName(o.authorized_by) : null, branch_name: branchName(o.branch_id) }));
    return { period: period(q), voids: v, summary: { totalVoids: v.length, totalValue: v.reduce((a, o) => a + o.total, 0), byStaff: byStaff(v, (o) => o.total) },
      price_differences: [], price_difference_summary: { count: 0, loss: 0, suspicious: 0 } };
  });
  r('GET', '/api/reports/refunds', ({ q }) => {
    const s = span(q.from, q.to);
    const rows = inB(D.orders, q).filter((o) => o.refunded_at && between(o.refunded_at, s) && (!q.cashier_id || o.cashier_id === q.cashier_id || o.refunded_by === q.cashier_id))
      .sort((a, b) => b.refunded_at.localeCompare(a.refunded_at))
      .map((o) => ({ id: o.id, order_number: o.order_number, order_type: o.order_type, total: o.total, refunded_amount: o.refunded_amount, refunded_at: o.refunded_at,
        refund_reason: o.refund_reason, refunded_by: o.refunded_by, refund_authorized_by: o.refund_authorized_by, cashier_id: o.cashier_id, created_at: o.created_at, branch_id: o.branch_id,
        branches: { name: branchName(o.branch_id) }, cashier_name: userName(o.cashier_id), refunded_by_name: o.refunded_by ? userName(o.refunded_by) : null,
        authorized_by_name: o.refund_authorized_by ? userName(o.refund_authorized_by) : null, branch_name: branchName(o.branch_id) }));
    return { period: period(q), refunds: rows, summary: { totalRefunds: rows.length, totalValue: rows.reduce((a, o) => a + o.refunded_amount, 0), byStaff: byStaff(rows, (o) => o.refunded_amount) } };
  });

  r('GET', '/api/reports/tax', ({ q }) => {
    const os = ordersIn(q); const agg = sumTax(os); const cats = {}; const brs = {};
    os.forEach((o) => { const f = orderTax(o); const itTot = o.items.reduce((a, it) => a + it.subtotal, 0);
      o.items.forEach((it) => { const w = itTot ? it.subtotal / itTot : 0; const c = it.category_name || 'Uncategorised';
        const v = cats[c] ||= { category: c, grossSales: 0, vatAmount: 0, ctlAmount: 0, netSales: 0 }; v.grossSales += f.net * w; v.vatAmount += f.vat * w; v.ctlAmount += f.ctl * w; v.netSales += (f.net - f.vat - f.ctl) * w; });
      const b = brs[o.branch_id] ||= { branchName: branchName(o.branch_id), grossSales: 0, vatAmount: 0, ctlAmount: 0, netSales: 0 }; b.grossSales += f.net; b.vatAmount += f.vat; b.ctlAmount += f.ctl; b.netSales += f.netOfTax; });
    return { period: period(q), rates: { vatRate: D.business.vat_rate, ctlRate: D.business.ctl_rate || 0 },
      summary: { grossSales: agg.net, vatTotal: agg.vat, ctlTotal: agg.ctl, netSales: agg.netOfTax, totalOrders: os.length, refundedOrders: agg.refundedCount, refundedAmount: agg.refunded },
      byCategory: Object.values(cats).sort((a, b) => b.grossSales - a.grossSales), byBranch: Object.values(brs).sort((a, b) => b.grossSales - a.grossSales) };
  });

  r('GET', '/api/reports/staff', ({ q }) => {
    const m = {};
    ordersIn(q).forEach((o) => { const v = m[o.cashier_id] ||= { name: userName(o.cashier_id), orders: 0, revenue: 0, methods: {} }; v.orders++; const kept = orderTax(o).net; v.revenue += kept;
      const paid = o.payments.reduce((a, p) => a + p.amount, 0) || 1; o.payments.forEach((p) => { v.methods[p.method] = (v.methods[p.method] || 0) + kept * p.amount / paid; }); });
    return { staff: Object.entries(m).map(([id, v]) => ({ staff_id: id, staff_name: v.name, orders: v.orders, revenue: v.revenue, avg_order_value: v.orders ? v.revenue / v.orders : 0, voids: 0,
      by_method: Object.entries(v.methods).map(([method, amount]) => ({ method, amount: r2(amount) })).sort((a, b) => b.amount - a.amount) })).sort((a, b) => b.revenue - a.revenue) };
  });

  r('GET', '/api/reports/inventory', ({ q }) => {
    const m = itemMix(ordersIn(q));
    const adj = (D.ext.stock && Array.isArray(D.ext.stock.adjustments)) ? D.ext.stock.adjustments : [];
    const s = span(q.from, q.to); const adjs = inB(adj, q).filter((a) => a.created_at && between(a.created_at, s));
    const am = {}; adjs.forEach((a) => { const v = am[a.product_id] ||= { name: (byId(D.products, a.product_id) || {}).name || 'Unknown', restocked: 0, written_off: 0 };
      if (a.adjustment_type === 'add') v.restocked += Number(a.quantity); if (a.adjustment_type === 'remove') v.written_off += Number(a.quantity); });
    const keys = new Set([...Object.keys(m), ...Object.keys(am)]);
    return { summary: [...keys].map((k) => ({ product_id: k, name: (m[k] || am[k]).name, sold: r2((m[k] || {}).qty || 0), revenue: (m[k] || {}).revenue || 0,
      restocked: (am[k] || {}).restocked || 0, written_off: (am[k] || {}).written_off || 0 })).sort((a, b) => b.sold - a.sold), adjustments: adjs };
  });

  // A dish's recipe: the stock area's (D.ext.stock.recipes) when it keeps them as rows, else the same recipes its sales
  // take off the ingredients' stock (stock.cjs RECIPES, repeated here): product → [ingredient, quantity per serving].
  const RECIPES = { p1: [['ing-goat', 1.1]], p2: [['ing-goat', 0.55]], p3: [['ing-wings', 0.35]], p4: [['ing-chicken', 0.25]], p5: [['ing-chicken', 0.5]], p6: [['ing-goat', 0.6]],
    p8: [['ing-beef', 0.15]], p9: [['ing-tilapia', 1]], p10: [['ing-rice', 0.2], ['ing-masala', 0.05]], p12: [['ing-beef', 0.18]], p13: [['ing-potato', 0.35], ['ing-oil', 0.05]],
    p14: [['ing-tomato', 0.15], ['ing-onion', 0.08], ['ing-dhania', 0.1]], p15: [['ing-maize', 0.25]], p16: [['ing-wheat', 0.12]], p17: [['ing-passion', 0.15], ['ing-sugar', 0.02]],
    p19: [['ing-milk', 0.15], ['ing-tea', 0.005], ['ing-sugar', 0.02]] };
  const recipesOf = () => {
    if (D.ext.stock && Array.isArray(D.ext.stock.recipes) && D.ext.stock.recipes.length) return D.ext.stock.recipes;
    if (!D.food) return null;
    return Object.entries(RECIPES).flatMap(([pid, lines]) => lines.map(([ing, qty]) => ({ product_id: pid, ingredient_id: ing, quantity_per_serving: qty })));
  };
  // Food cost: what each dish's recipe costs (the stock area's recipes when it keeps them, else the dish's cost price as
  // one "recipe" line) — ideal against what the kitchen's stock movements say was used.
  r('GET', '/api/reports/food-cost', ({ q }) => {
    const os = ordersIn(q);
    const sold = {}; os.forEach((o) => o.items.forEach((it) => { const v = sold[it.product_id] ||= { name: it.product_name, qtySold: 0, revenue: 0 }; v.qtySold += it.quantity; v.revenue += it.subtotal; }));
    const totalRevenue = Object.values(sold).reduce((a, v) => a + v.revenue, 0);
    const recipes = recipesOf();
    const ings = (D.ext.stock && Array.isArray(D.ext.stock.ingredients)) ? D.ext.stock.ingredients : [];
    if (!os.length || !recipes || !recipes.length) return { period: period(q), summary: { totalIdealCost: 0, totalActualCost: 0, foodCostPct: 0, totalRevenue: r2(totalRevenue) }, products: [], ingredients: [] };
    const ideal = {}; const own = {};
    recipes.forEach((rc) => { const ing = byId(ings, rc.ingredient_id); const used = (sold[rc.product_id] || {}).qtySold; if (!ing) return;
      const unitCost = Number(ing.unit_cost) || 0; own[rc.product_id] = (own[rc.product_id] || 0) + Number(rc.quantity_per_serving) * unitCost;
      if (!used) return; const qty = Number(rc.quantity_per_serving) * used;
      const v = ideal[ing.id] ||= { name: ing.name, unit: ing.unit, unitCost: unitCost || null, idealQty: 0, idealCost: 0 }; v.idealQty += qty; v.idealCost += qty * unitCost; });
    const ingredients = Object.entries(ideal).map(([id, v], i) => { const actualQty = v.idealQty * (1 + [0.06, 0.02, -0.01, 0.09, 0.03][i % 5]);
      return { ingredient_id: id, name: v.name, unit: v.unit, unit_cost: v.unitCost, idealQty: Math.round(v.idealQty * 1000) / 1000, actualQty: Math.round(actualQty * 1000) / 1000,
        variance: Math.round((actualQty - v.idealQty) * 1000) / 1000, variancePct: v.idealQty ? Math.round((actualQty - v.idealQty) / v.idealQty * 10000) / 100 : 0,
        idealCost: r2(v.idealCost), actualCost: v.unitCost ? r2(actualQty * v.unitCost) : null }; }).sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance));
    const products = Object.entries(sold).filter(([id]) => own[id] != null).map(([id, v]) => { const ic = own[id] * v.qtySold;
      return { product_id: id, name: v.name, qtySold: v.qtySold, revenue: r2(v.revenue), idealCost: r2(ic), grossMargin: v.revenue ? Math.round((v.revenue - ic) / v.revenue * 10000) / 100 : 0,
        costPct: v.revenue ? Math.round(ic / v.revenue * 10000) / 100 : 0 }; }).sort((a, b) => b.idealCost - a.idealCost);
    const ti = ingredients.reduce((a, i) => a + i.idealCost, 0); const ta = ingredients.reduce((a, i) => a + (i.actualCost || 0), 0);
    return { period: period(q), summary: { totalRevenue: r2(totalRevenue), totalIdealCost: r2(ti), totalActualCost: r2(ta), foodCostPct: totalRevenue ? Math.round(ti / totalRevenue * 10000) / 100 : 0,
      variance: r2(ta - ti) }, products, ingredients };
  });

  r('GET', '/api/reports/splh', ({ q }) => {
    const s = span(q.from, q.to);
    const shifts = inB(D.shifts, q).filter((x) => x.status === 'closed' && between(x.opened_at, s));
    if (!shifts.length) return { period: period(q), summary: { totalRevenue: 0, totalHours: 0, splh: 0, labourCostPct: null }, shifts: [], staff: [] };
    const rev = {}; D.orders.filter((o) => o.status === 'completed').forEach((o) => { rev[o.shift_id] = (rev[o.shift_id] || 0) + orderTax(o).net; });
    const rows = shifts.map((x) => { const revenue = rev[x.id] || 0; const hours = Math.max(0, (new Date(x.closed_at) - new Date(x.opened_at)) / 3600000);
      const rate = X.rates[x.cashier_id] ?? null; const lc = rate !== null ? rate * hours : null;
      return { shift_id: x.id, cashier_id: x.cashier_id, cashier_name: userName(x.cashier_id), branch_name: branchName(x.branch_id), opened_at: x.opened_at, closed_at: x.closed_at,
        hours: r2(hours), revenue: r2(revenue), splh: r2(hours ? revenue / hours : 0), hourly_rate: rate, labour_cost: lc !== null ? r2(lc) : null,
        labour_pct: lc !== null && revenue ? r2(lc / revenue * 100) : null }; });
    const sm = {}; rows.forEach((x) => { const v = sm[x.cashier_id] ||= { cashier_id: x.cashier_id, name: x.cashier_name, shifts: 0, totalHours: 0, totalRevenue: 0, totalLabour: 0, hasRate: false };
      v.shifts++; v.totalHours += x.hours; v.totalRevenue += x.revenue; if (x.labour_cost !== null) { v.totalLabour += x.labour_cost; v.hasRate = true; } });
    const staff = Object.values(sm).map((v) => ({ ...v, splh: v.totalHours ? r2(v.totalRevenue / v.totalHours) : 0, labour_pct: v.hasRate && v.totalRevenue ? r2(v.totalLabour / v.totalRevenue * 100) : null }))
      .sort((a, b) => b.splh - a.splh);
    const tr = rows.reduce((a, x) => a + x.revenue, 0); const th = rows.reduce((a, x) => a + x.hours, 0); const tl = rows.reduce((a, x) => a + (x.labour_cost || 0), 0);
    return { period: period(q), summary: { totalRevenue: r2(tr), totalHours: r2(th), splh: th ? r2(tr / th) : 0, totalLabour: r2(tl), labourCostPct: tr ? r2(tl / tr * 100) : null }, shifts: rows, staff };
  });

  // The monthly pack (reports-monthly.ts, lib/monthlyPackData.ts → lib/monthlyPack.ts buildPack): one branch, one month.
  const packBranch = (q) => branchOf(q);
  r('GET', '/api/reports/monthly', ({ q }) => {
    const bid = packBranch(q); if (!bid) return status(400, { error: 'Pick a branch — the monthly pack is one branch at a time.' });
    const days = rules().monthDays(String(q.month || '')); if (!days.length) return status(400, { error: 'month must be YYYY-MM' });
    const inMonth = (d) => d >= days[0] && d <= days[days.length - 1];
    const orders = D.orders.filter((o) => o.branch_id === bid && o.status === 'completed' && inMonth(dayOf(o.created_at)))
      .map((o) => ({ day: dayOf(o.created_at), payments: o.payments.map((p) => ({ method: p.method, amount: p.amount, status: p.status }))
        .concat(o.refunded_at ? [{ method: o.payments[0].method, amount: -o.refunded_amount, status: 'refunded' }] : []) }));
    const shifts = D.shifts.filter((s) => s.branch_id === bid && inMonth(dayOf(s.opened_at))).map((s) => ({ day: dayOf(s.opened_at), cashier: userName(s.cashier_id), closed: s.status !== 'open',
      expected: s.expected_methods || null, confirmed: s.confirmed_methods || null, reasons: s.confirm_reasons || null }));
    const expenses = allExpenses().filter((e) => e.branch_id === bid && inMonth(expDate(e))).map((e) => ({ day: expDate(e), type: (expCat(e) || {}).name || null,
      description: e.description || e.note || '', amount: e.amount, method: e.payment_method || 'cash', by: e.recorded_by ? userName(e.recorded_by) : null }));
    const floats = ((D.ext.pos && D.ext.pos.floats) || []).filter((f) => f.branch_id === bid && inMonth(dayOf(f.created_at))).map((f) => ({ day: dayOf(f.created_at), type: f.type, amount: f.amount, reason: f.reason || null }));
    const movements = X.movements.filter((m) => m.branch_id === bid && inMonth(m.movement_date)).map((m) => ({ day: m.movement_date, method: m.method, kind: m.kind, amount: m.amount, note: m.note, by: m.recorded_by_name }));
    return rules().buildPack({ businessName: D.business.name, branchName: branchName(bid), currency: 'KES', month: q.month, days, orders, shifts, expenses, floats, movements });
  });
  r('GET', '/api/reports/monthly/movements', ({ q }) => {
    const bid = packBranch(q); if (!bid) return status(400, { error: 'Pick a branch — the monthly pack is one branch at a time.' });
    const days = rules().monthDays(String(q.month || '')); if (!days.length) return status(400, { error: 'month must be YYYY-MM' });
    return X.movements.filter((m) => m.branch_id === bid && m.movement_date >= days[0] && m.movement_date <= days[days.length - 1])
      .sort((a, b) => a.movement_date.localeCompare(b.movement_date)).map(({ branch_id, ...m }) => m);
  });
  r('POST', '/api/reports/monthly/movements', ({ body }) => {
    if (!body.branch_id || !(Number(body.amount) > 0)) return status(400, { error: 'Enter an amount greater than zero.' });
    const m = { id: 'mm-new-' + (X.movements.length + 1), branch_id: body.branch_id, movement_date: body.movement_date || today, method: body.method || 'cash', kind: body.kind || 'other_income',
      amount: Number(body.amount), note: body.note || null, recorded_by_name: D.me.name, created_at: D.iso(D.now) };
    X.movements.push(m); const { branch_id, ...out } = m; return { __status: 201, json: out };
  });
  r('DELETE', '/api/reports/monthly/movements/:id', ({ params }) => { X.movements = X.movements.filter((m) => m.id !== params.id); return { ok: true }; });

  // M-Pesa unmatched (c2b.ts GET /unmatched) and the M-Pesa statement's sales (mpesaStatement.ts GET /sales): one branch.
  const dayRange = (q) => ({ from: q.from || today, to: q.to || q.from || today });
  r('GET', '/api/payments/c2b/unmatched', ({ q }) => {
    const d = dayRange(q); const bid = branchOf(q);
    const payments = X.c2b.filter((p) => (!bid || p.branch_id === bid) && dayOf(p.paid_at) >= d.from && dayOf(p.paid_at) <= d.to).map(({ branch_id, ...p }) => p);
    return { ...d, payments, total: r2(payments.reduce((a, p) => a + p.amount, 0)), licensed: true };
  });
  r('POST', '/api/mpesa/c2b-settings/payments/:id/release', ({ params }) => { const p = X.c2b.find((x) => x.trans_id === params.id); if (p) Object.assign(p, { status: 'waiting', held_by: null, held_at: null }); return { ok: true }; });
  r('GET', '/api/payments/mpesa-statement/sales', ({ q }) => {
    const d = dayRange(q); const bid = branchOf(q);
    const sales = D.orders.filter((o) => o.status === 'completed' && (!bid || o.branch_id === bid) && dayOf(o.created_at) >= d.from && dayOf(o.created_at) <= d.to)
      .flatMap((o) => o.payments.filter((p) => p.method === 'mpesa' && p.status === 'completed').map((p) => ({ id: p.id, amount: p.amount, reference: p.reference, at: p.created_at,
        order_number: o.order_number, cashier: userName(o.cashier_id), branch: branchName(o.branch_id) })));
    return { ...d, sales };
  });

  // ── Analytics (analytics.ts): the aggregates the SQL functions return, from D, then the cloud's own rules ──────────────
  const actx = (q) => {
    const R = rules(); const fb = R.defaultRange(today);
    const from = q.from || fb.from; const to = q.to || fb.to; const s = R.businessRangeEAT(from, to, 0);
    return { branch: branchOf(q), from, to, start: s.start, end: s.end, cutoff: 0, costs: true };
  };
  const prevCtx = (c) => { const R = rules(); const p = R.previousPeriod(c.from, c.to); const s = R.businessRangeEAT(p.from, p.to, 0); return { ...c, from: p.from, to: p.to, start: s.start, end: s.end }; };
  const aOrders = (c, st = ['completed']) => D.orders.filter((o) => st.includes(o.status) && (!c.branch || o.branch_id === c.branch) && between(o.created_at, c));
  const isoDow = (iso) => { const d = new Date(iso).getDay(); return d === 0 ? 7 : d; };
  const menuRows = (c) => { const m = {}; aOrders(c).forEach((o) => o.items.forEach((it) => { const p = byId(D.products, it.product_id) || {};
    const v = m[it.product_id] ||= { product_id: it.product_id, product_name: it.product_name, category_name: it.category_name, qty: 0, revenue: 0, unit_cost: p.cost_price ?? null, cost_source: p.cost_price != null ? 'product' : null };
    v.qty += it.quantity; v.revenue += it.subtotal; })); return Object.values(m); };
  const menu = (c) => rules().classifyMenu(menuRows(c));
  const heat = (c) => { const m = {}; aOrders(c).forEach((o) => { const t = new Date(o.created_at); const k = `${isoDow(o.created_at)}|${t.getHours()}`;
    const v = m[k] ||= { dow: isoDow(o.created_at), hour: t.getHours(), revenue: 0, orders: 0 }; v.revenue += o.total; v.orders++; }); return rules().summariseHeatmap(Object.values(m)); };
  const leakRows = (c) => {
    const os = aOrders(c, ['completed', 'voided']); const blank = () => ({ orders: 0, voids: 0, void_value: 0, item_voids: 0, item_void_value: 0, refunds: 0, refund_value: 0, discounts: 0, discount_value: 0, wastage: 0, wastage_value: 0, drawer_variance: 0, day_close_variance: 0 });
    const byC = {}; const byD = {};
    const add = (v, o) => { v.orders++; if (o.status === 'voided') { v.voids++; v.void_value += o.total; } if (o.refunded_at) { v.refunds++; v.refund_value += o.refunded_amount; } };
    os.forEach((o) => { add(byC[o.cashier_id] ||= blank(), o); add(byD[dayOf(o.created_at)] ||= blank(), o); });
    D.shifts.filter((s) => s.status === 'closed' && (!c.branch || s.branch_id === c.branch) && between(s.opened_at, c)).forEach((s) => {
      if (byC[s.cashier_id]) byC[s.cashier_id].drawer_variance += s.cash_variance || 0; const d = byD[dayOf(s.opened_at)]; if (d) d.drawer_variance += s.cash_variance || 0; });
    return [...Object.entries(byC).map(([id, v]) => ({ by_cashier: true, cashier_id: id, day: null, ...v })), ...Object.entries(byD).map(([day, v]) => ({ by_cashier: false, cashier_id: null, day, ...v }))];
  };
  const names = Object.fromEntries(D.users.map((u) => [u.id, u.name]));
  const leaks = (c) => rules().summariseLeaks(leakRows(c), names);
  const dailyRows = (c, p) => { const m = {}; D.orders.filter((o) => o.status === 'completed' && (!c.branch || o.branch_id === c.branch) && o.created_at >= p.start && o.created_at <= c.end)
    .forEach((o) => { const d = dayOf(o.created_at); const t = m[d] ||= { day: d, method: null, revenue: 0, orders: 0 }; t.revenue += o.total - (o.refunded_amount || 0); t.orders++;
      o.payments.forEach((pm) => { const k = `${d}|${pm.method}`; const v = m[k] ||= { day: d, method: pm.method, revenue: 0, orders: 0 }; v.revenue += pm.amount; v.orders++; }); });
    return Object.values(m); };
  const itemTimes = (c) => { const R = rules(); const per = {}; const tot = {};
    aOrders(c).forEach((o) => { const t = new Date(o.created_at); const k = `${isoDow(o.created_at)}|${t.getHours()}`;
      o.items.forEach((it) => { const p = per[it.product_id] ||= { name: it.product_name, qty: 0, revenue: 0, cells: {} }; p.qty += it.quantity; p.revenue += it.subtotal;
        const cc = p.cells[k] ||= [isoDow(o.created_at), t.getHours(), 0, 0]; cc[2] += it.quantity; cc[3] += it.subtotal;
        const tc = tot[k] ||= [isoDow(o.created_at), t.getHours(), 0, 0]; tc[2] += it.quantity; tc[3] += it.subtotal; }); });
    const rows = Object.entries(per).sort((a, b) => b[1].qty - a[1].qty).slice(0, R.ITEM_TIMES_LIMIT)
      .map(([id, p]) => ({ is_total: false, product_id: id, product_name: p.name, qty: p.qty, revenue: p.revenue, cells: Object.values(p.cells) }));
    rows.push({ is_total: true, product_id: null, product_name: null, qty: 0, revenue: 0, cells: Object.values(tot) });
    return R.summariseItemTimes(rows, 0); };
  const togetherOf = (c) => { const R = rules(); const os = aOrders(c); const inOrders = {}; const pairs = {}; let multi = 0;
    os.forEach((o) => { const ids = [...new Set(o.items.map((it) => it.product_id))].sort(); ids.forEach((id) => { inOrders[id] = (inOrders[id] || 0) + 1; }); if (ids.length > 1) multi++;
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const k = ids[i] + '|' + ids[j]; pairs[k] = (pairs[k] || 0) + 1; } });
    const pname = (id) => (byId(D.products, id) || {}).name || 'Item';
    const rows = [{ kind: 'total', orders: os.length, multi_orders: multi, a_id: null, a_name: null, a_fuel: null, a_orders: null, b_id: null, b_name: null, b_fuel: null, b_orders: null, together: null },
      ...Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, R.TOGETHER_LIMIT).map(([k, n]) => { const [a, b] = k.split('|');
        return { kind: 'pair', orders: null, multi_orders: null, a_id: a, a_name: pname(a), a_fuel: false, a_orders: inOrders[a], b_id: b, b_name: pname(b), b_fuel: false, b_orders: inOrders[b], together: n }; })];
    return R.summariseTogether(rows, D.business.type); };
  const days = (c) => rules().rangeDays(c.from, c.to) ?? 1;
  const levelsOf = (bid) => { const st = D.ext.stock || {}; let lv = st.levels || null; if (lv instanceof Map) lv = [...lv.values()]; if (!Array.isArray(lv)) return null;
    return Object.fromEntries(lv.filter((x) => x.branch_id === bid && (byId(D.products, x.product_id) || {}).track_stock).map((x) => [x.product_id, Number(x.quantity)])); };
  const stockUse = (c) => { const R = rules(); const p = prevCtx(c); const bid = c.branch; const lv = bid ? levelsOf(bid) : null;
    const sold = {}; const prev = {};
    aOrders(c).forEach((o) => o.items.forEach((it) => { sold[it.product_id] = (sold[it.product_id] || 0) + it.quantity; }));
    aOrders(p).forEach((o) => o.items.forEach((it) => { prev[it.product_id] = (prev[it.product_id] || 0) + it.quantity; }));
    const rows = D.products.filter((x) => x.track_stock).map((x) => ({ kind: 'product', item_id: x.id, item_name: x.name, unit: x.unit_label || null, by_piece: false,
      sold: sold[x.id] || 0, wasted: 0, prev_sold: prev[x.id] || 0, prev_wasted: 0, on_hand: lv && lv[x.id] != null ? lv[x.id] : null }));
    return R.summariseStockUse(rows, days(c), !!(bid && lv), bid ? null : R.STOCK_NOTE_ALL); };
  const customersOf = (c) => { const R = rules(); const p = prevCtx(c); const now = aOrders(c); const pv = aOrders(p);
    const rows = [{ kind: 'period', which: 'now', orders: now.length, sales: now.reduce((a, o) => a + o.total, 0), linked_orders: 0, linked_sales: 0, customers: 0, new_customers: 0 },
      { kind: 'period', which: 'prev', orders: pv.length, sales: pv.reduce((a, o) => a + o.total, 0), linked_orders: 0, linked_sales: 0, customers: 0, new_customers: 0 }];
    const t = {}; now.forEach((o) => { const k = `${dayOf(o.created_at)}|${o.order_type}`; const v = t[k] ||= { kind: 'type', day: dayOf(o.created_at), order_type: o.order_type, orders: 0, sales: 0 }; v.orders++; v.sales += o.total; });
    return R.summariseCustomers([...rows, ...Object.values(t)], c.from, c.to, today < c.to ? today : c.to, false); };
  const creditOf = () => { const R = rules(); return { asOf: D.iso(D.now), ...R.summariseCredit(D.customers.filter((x) => x.credit_balance > 0).map((x, i) => ({ customer_id: x.id, customer_name: x.name, phone: x.phone,
    balance: x.credit_balance, owed: x.credit_balance, d0_30: i ? x.credit_balance : x.credit_balance * 0.6, d31_60: i ? 0 : x.credit_balance * 0.4, d61_90: 0, d90_plus: 0, unaged: 0,
    oldest_at: D.iso(D.at(i ? 12 : 41, 12, 0)), disputed_count: 0, disputed_amount: 0 }))) }; };
  const costsOf = (c) => rules().buildCosts({ menu: menu(c), menuPrev: menu(prevCtx(c)), watch: [], days: days(c) });
  const branchWork = (c) => { const R = rules(); const list = D.branches.map((b) => ({ id: b.id, name: b.name })).sort((a, b) => a.name.localeCompare(b.name));
    const per = list.map((b) => ({ ...c, branch: b.id }));
    const compare = R.compareBranches({ from: c.from, to: c.to, branches: list, daily: Object.fromEntries(list.map((b, k) => [b.id, dailyRows(per[k], prevCtx(per[k]))])),
      margins: Object.fromEntries(list.map((b, k) => [b.id, R.grossMarginPct(menu(per[k]))])), moves: null });
    return { available: true, count: list.length, limited: false, compare, moves: null }; };
  const per = (c) => ({ from: c.from, to: c.to, start: c.start, end: c.end });
  const overviewOf = (c) => { const R = rules(); const p = prevCtx(c);
    return R.buildOverview({ from: c.from, to: c.to, daily: dailyRows(c, p), leaksNow: leaks(c), leaksPrev: leaks(p), menuNow: menu(c), menuPrev: menu(p), costs: true }); };

  r('GET', '/api/analytics/overview', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...overviewOf(c), noCost: rules().noCostShare(menu(c)) }; });
  r('GET', '/api/analytics/menu-engineering', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...menu(c) }; });
  r('GET', '/api/analytics/heatmap', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, timeZone: 'Africa/Nairobi', ...heat(c) }; });
  r('GET', '/api/analytics/money-leaks', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...leaks(c) }; });
  r('GET', '/api/analytics/credit-ageing', ({ q }) => { const c = actx(q); return { branchId: c.branch, ...creditOf() }; });
  r('GET', '/api/analytics/item-times', ({ q }) => { const c = actx(q); const t = itemTimes(c);
    return { period: per(c), branchId: c.branch, timeZone: 'Africa/Nairobi', cutoff: 0, ...t, week: rules().weekPlan(t, c.from, c.to) }; });
  r('GET', '/api/analytics/stock', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...stockUse(c) }; });
  r('GET', '/api/analytics/customers', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...customersOf(c) }; });
  r('GET', '/api/analytics/costs', ({ q }) => { const c = actx(q); return { period: per(c), branchId: c.branch, ...costsOf(c) }; });
  r('GET', '/api/analytics/branches', ({ q }) => { const c = actx(q); const w = branchWork(c);
    return { period: per(c), branchId: c.branch, available: w.available, branchCount: w.count, limited: w.limited, note: null, compare: w.compare, moves: null, movesTotal: 0,
      movesNote: 'Stock moves appear once stock use is set up (Analytics is being set up).' }; });
  r('GET', '/api/analytics/together', ({ q }) => { const c = actx(q); const { strong, ...t } = togetherOf(c); return { period: per(c), branchId: c.branch, businessType: D.business.type, ...t }; });
  r('GET', '/api/analytics/insights', ({ q }) => { const c = actx(q);
    return { period: per(c), branchId: c.branch, insights: rules().buildInsights({ menu: menu(c), heatmap: heat(c), leaks: leaks(c), credit: creditOf() }) }; });
  r('GET', '/api/analytics/recommendations', ({ q }) => {
    const R = rules(); const c = actx(q); const p = prevCtx(c);
    const m = menu(c); const h = heat(c); const l = leaks(c); const cr = creditOf(); const t = itemTimes(c);
    const overview = overviewOf(c); const bw = c.branch ? null : branchWork(c);
    const su = stockUse(c); const cu = customersOf(c); const cw = costsOf(c); const tg = togetherOf(c);
    const lv = c.branch ? levelsOf(c.branch) : null;
    const every = R.allRecommendations({ days: days(c), costs: true, menu: m, heatmap: h, leaks: l, credit: cr, times: t, from: c.from, to: c.to, today,
      stock: lv ? Object.entries(lv).map(([productId, onHand]) => ({ productId, onHand })) : null, stockUse: su, customers: cu, costWatch: cw,
      moves: null, branchCompare: bw ? bw.compare : null, branchInView: c.branch, together: tg, businessType: D.business.type });
    const recs = R.rankRecommendations(every);
    return { period: per(c), branchId: c.branch, costsHidden: false,
      summary: R.buildSummary({ from: c.from, to: c.to, today, overview, recommendations: recs }),
      recommendations: recs.map(({ score, ...x }) => x), found: R.valueFound(recs), stockNote: c.branch ? null : 'Pick a branch to see what is running low — stock is counted per branch.',
      hooks: R.tileHooks({ costs: true, seesCredit: true, menu: m, heatmap: h, leaks: l, credit: cr, stockUse: su, customers: cu, costWatch: cw, recommendations: every, itemsSold: t.items.length,
        businessType: D.business.type, branches: bw ? { count: bw.count, moves: 0, underperforming: (bw.compare && bw.compare.underperforming || []).map((u) => ({ name: u.name, change: u.change })) } : null }) };
  });

  // ── Watch list (lossAlerts.ts): lib/lossAlertRules.ts detectLossAlerts over the last 7 days of D ──────────────────────
  X.dismissed ||= {};
  const lossInput = () => {
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const inWeek = (iso) => week.includes(dayOf(iso));
    const os = D.orders.filter((o) => inWeek(o.created_at));
    return { businessType: D.business.type, currency: 'KES', today, days: [today, addDays(today, -1)], week,
      branches: new Map(D.branches.map((b) => [b.id, b.name])), people: new Map(D.users.map((u) => [u.id, u.name])),
      workers: D.shifts.filter((s) => inWeek(s.opened_at)).map((s) => ({ branch_id: s.branch_id, date: dayOf(s.opened_at), staff_id: s.cashier_id })),
      voids: os.filter((o) => o.status === 'voided').map((o) => ({ id: o.id, branch_id: o.branch_id, date: dayOf(o.created_at), by: o.voided_by || o.cashier_id, total: o.total, paid: true })),
      refunds: os.filter((o) => o.refunded_at).map((o) => ({ id: o.id, branch_id: o.branch_id, date: dayOf(o.refunded_at), by: o.refunded_by, amount: o.refunded_amount })),
      discounts: [], dayCloses: [], prices: [], kitchen: [], parking: [],
      shifts: D.shifts.filter((s) => s.status === 'closed' && inWeek(s.closed_at) && Math.round((s.cash_variance || 0) * 100) !== 0)
        .map((s) => ({ id: s.id, branch_id: s.branch_id, date: dayOf(s.opened_at), staff_id: s.cashier_id, difference: s.cash_variance })) };
  };
  const lossSettings = () => rules().readLossSettings((D.ext.settings || {}).loss_alerts ?? null);
  r('GET', '/api/loss-alerts', ({ q }) => {
    const R = rules(); const bid = branchOf(q);
    const found = R.detectLossAlerts(lossInput(), lossSettings()).map((a, i) => ({ ...a, id: `la-${a.key || i}`, notified_at: D.iso(D.at(0, 7, 5)), created_at: D.iso(D.at(0, 7, 5)) }))
      .filter((a) => !X.dismissed[a.id] && (!bid || a.branch_id === bid) && a.staff_id !== D.me.id);
    const top = R.topLoss(found);
    return { alerts: top.map((a) => ({ id: a.id, kind: a.kind, label: R.kindLabel(a.kind, D.business.type).label, period: a.period, business_date: a.business_date, branch_id: a.branch_id,
      branch_name: a.branch_id ? branchName(a.branch_id) : '', staff_id: a.staff_id, staff_name: a.staff_id ? userName(a.staff_id) : '', count: a.count, amount: a.amount ?? null,
      peer_low: a.peer_low, peer_high: a.peer_high, message: a.message, link: a.link, notified_at: a.notified_at })), total: found.length, top: R.LOSS_TOP, ready: true };
  });
  r('PATCH', '/api/loss-alerts/:id/dismiss', ({ params }) => { if (X.dismissed[params.id]) return { ok: true, already: true }; X.dismissed[params.id] = true; return { ok: true }; });
  const lossView = (stored) => { const R = rules(); const fits = new Set(R.kindsFor(D.business.type));
    return { settings: R.readLossSettings(stored), defaults: R.LOSS_DEFAULTS, limits: R.LOSS_LIMITS, kinds: R.LOSS_KINDS.filter((k) => fits.has(k)).map((k) => ({ kind: k, ...R.kindLabel(k, D.business.type) })),
      needs_data: R.lossNeedsData(D.business.type), business_type: D.business.type }; };
  r('GET', '/api/loss-alerts/settings', () => (D.isOwner ? lossView((D.ext.settings || {}).loss_alerts ?? null) : status(403, { error: 'Only the owner can change loss-prevention alerts.' })));
  r('PUT', '/api/loss-alerts/settings', ({ body }) => { const clean = rules().cleanLossSettings(body.settings ?? body); if (!clean) return status(400, { error: 'Send the settings as an object.' });
    (D.ext.settings ||= {}).loss_alerts = clean; return lossView(clean); });
};
