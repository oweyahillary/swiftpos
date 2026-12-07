// People: the customers (routes/loyalty.ts — the CRM list, a profile, its purchase insights and points), credit accounts
// (routes/credit.ts — limits, the statement, repayments, adjustments, sales on account to confirm, the owner's settings),
// attendance (routes/attendance.ts — the report from the attendance device, people and numbers, shifts, devices),
// reservations and the waitlist (routes/reservations.ts) and the kitchen display's tickets (routes/kitchen.ts).
// The demo's own data is in D.ext.people, built here from D: more customers, some of the five weeks' sales put on them
// (so a profile's spend and visits agree with its purchases), credit ledgers that add up to each balance, punches.
const { status, r2, byId } = require('./util.cjs');

// A small fixed-seed random, so every capture shows the same figures.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// More regulars, so the list looks like a real business's (name, phone, e-mail or null, what they are).
const MORE = {
  hotels: [['Wanjiku Kamau', '0721 334 551', 'wanjiku.k@gmail.com'], ['Brian Otieno', '0710 882 004', null], ['Faith Njoroge', '0745 120 776', 'faithn@yahoo.com'],
    ['Daniel Mutua', '0722 609 318', null], ['Kilimani Tutors Ltd', '0733 410 900', 'accounts@kilimanitutors.co.ke'], ['Esther Achieng', '0712 448 260', null],
    ['Samuel Kiprono', '0768 301 552', 'sam.kiprono@gmail.com'], ['Mercy Wairimu', '0729 774 013', null], ['James Ndegwa', '0701 556 889', null],
    ['Zawadi Events', '0720 919 191', 'bookings@zawadievents.co.ke'], ['Collins Owino', '0757 230 641', null], ['Lucy Chebet', '0713 002 845', null],
    ['Hassan Abdi', '0726 660 412', null]],
  minimarts: [['Wanjiru Njoroge', '0721 455 902', null], ['Kevin Omondi', '0710 778 213', null], ['Pastor Mwangi', '0745 300 118', null],
    ['Salome Wambui', '0722 880 437', 'salome.w@gmail.com'], ['Kahawa Barbers', '0733 562 001', null], ['Rose Atieno', '0712 109 663', null],
    ['Githurai Hardware', '0768 991 240', 'githuraihardware@gmail.com'], ['Paul Kimani', '0729 404 517', null], ['Beatrice Nduta', '0701 330 984', null],
    ['Mama Fatuma Kiosk', '0720 615 078', null], ['Dennis Kiplagat', '0757 812 360', null], ['Grace Muthoni', '0713 220 495', null],
    ['Ibrahim Yusuf', '0726 041 773', null]],
};

module.exports = (r, D) => {
  const X = D.ext.people ||= {};
  const R = rng(D.biz === 'hotels' ? 77 : 99);
  const dayMs = 86_400_000;
  const userName = (id) => (D.users.find((u) => u.id === id) || {}).name || null;
  const branchName = (id) => (D.branches.find((b) => b.id === id) || {}).name || null;

  // ── Customers: the profile's five and more; some of the five weeks' completed sales are theirs ─────────────────────
  if (!X.built) {
    X.built = true;
    const extra = (MORE[D.biz] || []).map(([name, phone, email], i) => ({ id: 'cu' + (D.customers.length + i + 1), business_id: D.BIZ, name, phone, email,
      loyalty_points: 0, total_spent: 0, visit_count: 0, last_visit_at: null, created_at: D.iso(D.at(30 + i * 23, 11, 0)), credit_limit: 0, credit_balance: 0 }));
    D.customers.push(...extra);
    const kra = ['P051998877Q', 'P051223344M', null, null, 'P052110099K'];
    D.customers.forEach((c, i) => Object.assign(c, { status: 'active', notes: null, kra_pin: kra[i] ?? null, updated_at: c.created_at,
      created_at: i < 5 ? D.iso(D.at(420 - i * 40, 10, 0)) : c.created_at }));
    // Weights: the first ones are the regulars. Customers 13+ are old faces not seen lately (at risk / lost), one is new.
    const n = D.customers.length;
    const regular = D.customers.slice(0, Math.min(12, n));
    const w = regular.map((c, i) => [c, i < 5 ? 10 - i : 3 + (i % 3)]);
    const tot = w.reduce((a, [, x]) => a + x, 0);
    const pick = (x) => { for (const [c, k] of w) { if ((x -= k) < 0) return c; } return w[0][0]; };
    for (const o of D.orders) {
      if (o.status !== 'completed') continue;
      if ((hash(o.id) % 1000) / 1000 > 0.085) continue;
      const c = pick(((hash(o.id + 'c') % 10000) / 10000) * tot);
      o.customer_id = c.id; o.customer_name = c.name; o.customer_phone = c.phone;
    }
    // The last regular joined this week: one visit only (the "New" segment).
    const fresh = regular[regular.length - 1];
    fresh.created_at = D.iso(D.at(3, 12, 0));
    D.orders.forEach((o) => { if (o.customer_id === fresh.id && Date.parse(o.created_at) < Date.parse(fresh.created_at)) { o.customer_id = null; o.customer_name = null; o.customer_phone = null; } });
    let firstFresh = true;
    D.orders.forEach((o) => { if (o.customer_id === fresh.id) { if (!firstFresh) { o.customer_id = null; o.customer_name = null; o.customer_phone = null; } firstFresh = false; } });
    // Spend, visits and the last visit from their sales; points 1 a KES 10 (the earn rate), older history before the demo.
    D.customers.forEach((c, i) => {
      const mine = D.orders.filter((o) => o.customer_id === c.id);
      const before = i < 12 ? (i === regular.length - 1 ? 0 : 6 + (hash(c.id) % 14)) : 4 + (hash(c.id) % 6);
      const beforeSpend = before * (D.food ? 1350 : 820) * (0.8 + (hash(c.id + 's') % 40) / 100);
      c.visit_count = before + mine.length;
      c.total_spent = Math.round(beforeSpend + mine.reduce((a, o) => a + o.total, 0));
      c.loyalty_points = Math.floor(c.total_spent / 10);
      const last = mine.length ? mine.map((o) => o.created_at).sort().pop() : D.iso(D.at(i < 12 ? 20 : i === 12 ? 41 : 68 + i, 18, 0));
      c.last_visit_at = last; c.updated_at = last;
    });
    // Credit: who buys on account (the profile's first three, and a few more), a ledger per customer that adds up.
    const credit = D.food
      ? { cu1: [50000, 12400], cu2: [30000, 5600], cu3: [10000, 1800], cu10: [80000, 23650], cu15: [20000, 0] }
      : { cu1: [15000, 4350], cu2: [60000, 18900], cu3: [40000, 7200], cu10: [10000, 2600], cu14: [5000, 0] };
    D.customers.forEach((c) => { const v = credit[c.id]; c.credit_limit = v ? v[0] : 0; c.credit_balance = v ? v[1] : 0; c.credit_limit_locked = false; });
    X.ledger = {}; X.sales = []; X.limitLog = {};
    let seq = 0;
    for (const c of D.customers.filter((x) => x.credit_limit > 0)) {
      const lines = []; let bal = 0;
      const owner = D.users.find((u) => u.id === 'u-owner');
      X.limitLog[c.id] = [{ at: D.iso(D.at(60 + (hash(c.id) % 30), 10, 30)), by_name: owner.name, action: 'granted', from: 0, to: c.credit_limit, scope: 'business', branch_name: null }];
      // Charges (sales on account) and repayments over the five weeks, ending at the balance.
      const charges = []; const sz = D.food ? [1450, 2300, 3150, 4800, 6250, 1850] : [850, 1240, 2600, 3900, 1575, 5200];
      for (let d = 34; d >= 1; d -= 3 + (hash(c.id + d) % 4)) charges.push({ d, amt: sz[hash(c.id + 'a' + d) % sz.length] });
      const totalCharged = charges.reduce((a, x) => a + x.amt, 0);
      // repayments: what was charged minus the balance, paid in round sums
      let toRepay = Math.max(0, totalCharged - c.credit_balance); const pays = [];
      for (let d = 30; d >= 2 && toRepay > 0; d -= 7) { const amt = Math.min(toRepay, Math.round(totalCharged / 4 / 500) * 500 || 500); pays.push({ d, amt }); toRepay -= amt; }
      if (toRepay > 0) pays.push({ d: 1, amt: toRepay });
      const events = [...charges.map((x) => ({ ...x, type: 'charge' })), ...pays.map((x) => ({ ...x, type: 'payment' }))].sort((a, b) => b.d - a.d || (a.type === 'charge' ? -1 : 1));
      for (const e of events) {
        const bid = hash(c.id) % 3 === 2 ? 'br-2' : 'br-1'; const b = D.branches.find((x) => x.id === bid);
        const at = D.at(e.d, e.type === 'charge' ? 13 : 10, (hash(c.id + e.d) % 50));
        const amount = e.type === 'charge' ? e.amt : -e.amt; bal = r2(bal + amount);
        const id = `cl-${c.id}-${++seq}`;
        const cashier = D.users.find((u) => u.branch_id === bid && u.role_name === 'Cashier');
        const orderId = e.type === 'charge' ? `cr-${c.id}-${seq}` : null;
        lines.push({ id, type: e.type, amount, balance_after: bal, method: e.type === 'payment' ? (seq % 2 ? 'mpesa' : 'cash') : null,
          reference: e.type === 'payment' && seq % 2 ? 'S' + (hash(id) % 1e9).toString(36).toUpperCase().padEnd(9, 'Q') : null, notes: null,
          order_id: orderId, created_at: D.iso(at), branch_id: bid });
        if (orderId) X.sales.push({ order_id: orderId, order_number: `${b.code}-${String(9000 + (hash(orderId) % 900)).padStart(4, '0')}`, branch_id: bid,
          customer_id: c.id, amount: e.amt, state: 'confirmed', source: 'till', over_limit: false, cashier_id: cashier ? cashier.id : null,
          approved_at_sale_by: null, decided_by: bid === 'br-1' ? 'u-manager' : 'u-wl-manager', decided_by_name: null, decided_at: D.iso(new Date(at.getTime() + 5 * 3_600_000)), dispute_reason: null, sold_at: D.iso(at) });
      }
      // today's and yesterday's sales on account still wait for a manager (the newest charges, when they are recent)
      X.ledger[c.id] = lines;
      c.credit_balance = bal;
    }
    // Three recent sales on account, awaiting a manager's confirmation (today's), added on top.
    const recent = D.customers.filter((x) => x.credit_limit > 0).slice(0, 3);
    recent.forEach((c, i) => {
      const bid = i === 2 ? 'br-2' : 'br-1'; const b = D.branches.find((x) => x.id === bid);
      const at = D.at(i === 0 ? 0 : 1, i === 0 ? 13 : 19 - i, 12 + i * 9);
      const amt = D.food ? [3150, 1850, 2400][i] : [1240, 2650, 980][i];
      const cashier = D.users.find((u) => u.branch_id === bid && u.role_name === 'Cashier');
      const orderId = `cr-${c.id}-new${i}`; const bal = r2(c.credit_balance + amt);
      X.ledger[c.id].push({ id: `cl-${c.id}-new${i}`, type: 'charge', amount: amt, balance_after: bal, method: null, reference: null, notes: null, order_id: orderId, created_at: D.iso(at), branch_id: bid });
      c.credit_balance = bal;
      X.sales.push({ order_id: orderId, order_number: `${b.code}-${String(9400 + i * 37).padStart(4, '0')}`, branch_id: bid, customer_id: c.id, amount: amt, state: 'awaiting',
        source: 'till', over_limit: false, cashier_id: cashier ? cashier.id : null, approved_at_sale_by: null, decided_by: null, decided_by_name: null, decided_at: null, dispute_reason: null, sold_at: D.iso(at) });
    });
    X.creditSettings = { max_limit: D.food ? 100000 : 75000, partners_decide: false, branches: Object.fromEntries(D.branches.map((b) => [b.id, true])) };
    X.branchLimits = {};
  }

  const tier = (p) => (p >= 5000 ? { name: 'Gold', multiplier: 2.0, next: null } : p >= 1000 ? { name: 'Silver', multiplier: 1.5, next: 5000 } : { name: 'Bronze', multiplier: 1.0, next: 1000 });
  const crm = (c) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, kra_pin: c.kra_pin ?? null, loyalty_points: c.loyalty_points, total_spent: c.total_spent,
    visit_count: c.visit_count, status: c.status, notes: c.notes ?? null, created_at: c.created_at, updated_at: c.updated_at });
  const matches = (c, s) => { s = String(s || '').trim().toLowerCase(); if (!s) return true;
    return c.name.toLowerCase().includes(s) || String(c.phone || '').replace(/\s/g, '').includes(s.replace(/\s/g, '')) || String(c.email || '').toLowerCase().includes(s); };

  // GET /api/loyalty/customers?search=&page=&limit= → { customers: [... tier], total, page, limit } (newest first)
  r('GET', '/api/loyalty/customers', ({ q }) => {
    const page = Math.max(1, parseInt(q.page) || 1); const limit = Math.min(50, parseInt(q.limit) || 20);
    const all = D.customers.filter((c) => matches(c, q.search)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { customers: all.slice((page - 1) * limit, page * limit).map((c) => ({ ...crm(c), tier: tier(c.loyalty_points) })), total: all.length, page, limit };
  });
  r('GET', '/api/loyalty/customer', ({ q }) => {
    const c = D.customers.find((x) => String(x.phone).replace(/\s/g, '') === String(q.phone || '').replace(/\s/g, ''));
    return c ? { customer: crm(c), tier: tier(c.loyalty_points) } : status(404, { error: 'Customer not found' });
  });
  r('POST', '/api/loyalty/customer', ({ body }) => {
    if (!String(body.name || '').trim() || !String(body.phone || '').trim()) return status(400, { error: 'name and phone are required' });
    const c = { id: 'cu' + (D.customers.length + 1), business_id: D.BIZ, name: body.name.trim(), phone: body.phone.trim(), email: body.email || null, kra_pin: body.kra_pin || null,
      notes: body.notes || null, loyalty_points: 0, total_spent: 0, visit_count: 0, status: 'active', created_at: D.iso(D.now), updated_at: D.iso(D.now), credit_limit: 0, credit_balance: 0 };
    D.customers.push(c); X.ledger[c.id] = [];
    return { customer: crm(c), tier: tier(0) };
  });
  r('PATCH', '/api/loyalty/customer/:id', ({ params, body }) => {
    const c = byId(D.customers, params.id); if (!c) return status(404, { error: 'Customer not found' });
    for (const k of ['name', 'phone', 'email', 'notes', 'kra_pin']) if (body[k] !== undefined) c[k] = body[k];
    c.updated_at = D.iso(D.now);
    return { customer: crm(c), tier: tier(c.loyalty_points) };
  });
  r('DELETE', '/api/loyalty/customer/:id', ({ params }) => { const c = byId(D.customers, params.id); if (c) c.status = 'inactive'; return {}; });
  // Points: earned on each of their sales (1 a KES 10), newest first, the last 20.
  r('GET', '/api/loyalty/customer/:id/transactions', ({ params }) => ({
    transactions: D.orders.filter((o) => o.customer_id === params.id && o.status === 'completed').sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20)
      .map((o) => ({ id: 'lt-' + o.id, type: 'earn', points: Math.floor(o.total / 10), notes: `Order ${o.order_number}`, created_at: o.created_at, order_id: o.id })),
  }));
  r('GET', '/api/loyalty/customer/:id/insights', ({ params }) => {
    const orders = D.orders.filter((o) => o.customer_id === params.id && o.status === 'completed');
    const totalSpent = orders.reduce((a, o) => a + o.total, 0); const dates = orders.map((o) => o.created_at).sort();
    const items = new Map();
    orders.forEach((o) => o.items.forEach((it) => { const v = items.get(it.product_name) || { name: it.product_name, qty: 0, spent: 0 }; v.qty += it.quantity; v.spent += it.subtotal; items.set(it.product_name, v); }));
    const months = new Map();
    orders.forEach((o) => { const m = o.created_at.slice(0, 7); const v = months.get(m) || { month: m, spent: 0, orders: 0 }; v.spent += o.total; v.orders++; months.set(m, v); });
    const last = dates[dates.length - 1] || null;
    return {
      summary: { orders: orders.length, totalSpent, avgOrder: orders.length ? totalSpent / orders.length : 0, firstOrder: dates[0] || null, lastOrder: last,
        daysSinceLast: last ? Math.floor((D.now - Date.parse(last)) / dayMs) : null },
      topItems: [...items.values()].map((x) => ({ ...x, qty: r2(x.qty) })).sort((a, b) => b.qty - a.qty).slice(0, 8),
      monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-6),
    };
  });
  r('GET', '/api/loyalty/settings', () => ({ earnRate: 10 }));
  r('GET', '/api/loyalty/customer/:id/points', ({ params }) => { const c = byId(D.customers, params.id); const p = c ? c.loyalty_points : 0;
    return { enabled: true, points: p, tier: tier(p), earn_rate: 10 }; });

  // ── Credit accounts ─────────────────────────────────────────────────────────────────────────────────────────────────
  const acct = (c) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, credit_limit: c.credit_limit, credit_balance: c.credit_balance, status: c.status,
    available_credit: Math.max(0, c.credit_limit - c.credit_balance) });
  r('GET', '/api/credit/customers', ({ q }) => D.customers.filter((c) => (c.credit_limit > 0 || c.credit_balance > 0) && (!q.search || c.name.toLowerCase().includes(String(q.search).toLowerCase())))
    .sort((a, b) => b.credit_balance - a.credit_balance).map(acct));
  const marks = () => new Map(X.sales.map((s) => [s.order_id, s]));
  r('GET', '/api/credit/customer/:id', ({ params }) => {
    const c = byId(D.customers, params.id); if (!c) return status(404, { error: 'Customer not found' });
    const lines = (X.ledger[c.id] || []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);
    const M = marks();
    const owed = {}; (X.ledger[c.id] || []).forEach((l) => { if (l.branch_id) owed[l.branch_id] = r2((owed[l.branch_id] || 0) + l.amount); });
    const lim = X.branchLimits[c.id] || {};
    const ids = [...new Set([...Object.keys(owed), ...Object.keys(lim)])];
    return {
      customer: { ...acct(c), credit_limit_locked: !!c.credit_limit_locked },
      branches: ids.map((id) => ({ branch_id: id, branch_name: branchName(id), owed: owed[id] || 0, credit_limit: lim[id] ? lim[id].credit_limit : null,
        set_by_name: lim[id] ? lim[id].set_by_name : null, set_at: lim[id] ? lim[id].set_at : null })),
      ledger: lines.map((l) => { const m = l.order_id && l.type === 'charge' ? M.get(l.order_id) : null;
        return m ? { ...l, confirm_state: m.state, dispute_reason: m.dispute_reason, decided_by_name: m.decided_by_name || userName(m.decided_by) } : l; }),
    };
  });
  r('GET', '/api/credit/candidates', ({ q }) => D.customers.filter((c) => c.status === 'active' && matches(c, q.search)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20).map(acct));
  r('PATCH', '/api/credit/customer/:id/limit', ({ params, body }) => {
    const c = byId(D.customers, params.id); if (!c) return status(404, { error: 'Customer not found' });
    const limit = Number(body.credit_limit); if (!Number.isFinite(limit) || limit < 0) return status(400, { error: 'credit_limit must be a non-negative number' });
    if (X.creditSettings.max_limit && limit > X.creditSettings.max_limit && !D.isOwner) return status(403, { error: 'Above the owner’s maximum.' });
    const from = c.credit_limit; c.credit_limit = limit;
    if (typeof body.locked === 'boolean') c.credit_limit_locked = body.locked;
    if (from !== limit) (X.limitLog[c.id] ||= []).unshift({ at: D.iso(D.now), by_name: D.me.name, action: from === 0 ? 'granted' : limit === 0 ? 'removed' : 'changed', from, to: limit, scope: 'business', branch_name: null });
    X.ledger[c.id] ||= [];
    return { id: c.id, credit_limit: c.credit_limit, credit_balance: c.credit_balance };
  });
  r('GET', '/api/credit/customer/:id/history', ({ params }) => ({
    limits: X.limitLog[params.id] || [],
    sales: X.sales.filter((s) => s.customer_id === params.id).sort((a, b) => b.sold_at.localeCompare(a.sold_at)).slice(0, 50).map((s) => ({
      order_id: s.order_id, order_number: s.order_number, sold_at: s.sold_at, amount: s.amount, state: s.state, source: s.source, over_limit: s.over_limit,
      branch_name: branchName(s.branch_id), cashier_name: userName(s.cashier_id), approved_by_name: userName(s.approved_at_sale_by), decided_by_name: s.decided_by_name || userName(s.decided_by) })),
  }));
  const post = (c, type, amount, extra) => {
    const bal = r2(c.credit_balance + amount); c.credit_balance = bal;
    (X.ledger[c.id] ||= []).push({ id: `cl-${c.id}-${Date.now()}`, type, amount, balance_after: bal, method: null, reference: null, notes: null, order_id: null,
      created_at: D.iso(D.now), branch_id: D.me.branch_id || 'br-1', ...extra });
    return { credit_balance: bal };
  };
  r('POST', '/api/credit/customer/:id/payment', ({ params, body }) => {
    const c = byId(D.customers, params.id); if (!c) return status(404, { error: 'Customer not found' });
    const amt = Number(body.amount); if (!(amt > 0)) return status(400, { error: 'amount must be a positive number' });
    return post(c, 'payment', -Math.abs(amt), { method: body.method || null, reference: body.reference || null, notes: body.notes || null });
  });
  r('POST', '/api/credit/customer/:id/adjustment', ({ params, body }) => {
    const c = byId(D.customers, params.id); if (!c) return status(404, { error: 'Customer not found' });
    const amt = Number(body.amount); if (!amt) return status(400, { error: 'amount must be a non-zero number' });
    if (!String(body.notes || '').trim()) return status(400, { error: 'A reason (notes) is required for an adjustment' });
    return post(c, 'adjustment', amt, { notes: body.notes.trim() });
  });
  r('GET', '/api/credit/settings', () => ({ max_limit: X.creditSettings.max_limit, partners_decide: X.creditSettings.partners_decide, is_owner: D.isOwner,
    branches: D.branches.slice().sort((a, b) => a.name.localeCompare(b.name)).map((b) => ({ id: b.id, name: b.name, credit_enabled: X.creditSettings.branches[b.id] !== false })) }));
  r('PUT', '/api/credit/settings', ({ body }) => {
    if (!D.isOwner) return status(403, { error: 'Only the owner sets the credit maximum and who decides credit at a branch.', code: 'OWNER_ONLY' });
    if (body.max_limit !== undefined) X.creditSettings.max_limit = body.max_limit === null || body.max_limit === '' ? null : Number(body.max_limit);
    if (typeof body.partners_decide === 'boolean') X.creditSettings.partners_decide = body.partners_decide;
    return { max_limit: X.creditSettings.max_limit, partners_decide: X.creditSettings.partners_decide };
  });
  r('PUT', '/api/credit/branches/:branchId', ({ params, body }) => { X.creditSettings.branches[params.branchId] = !!body.enabled; return { branch_id: params.branchId, credit_enabled: !!body.enabled }; });
  r('PUT', '/api/credit/customer/:id/branch-limit', ({ params, body }) => {
    const m = X.branchLimits[params.id] ||= {};
    if (body.credit_limit === null) delete m[body.branch_id];
    else m[body.branch_id] = { credit_limit: Number(body.credit_limit), set_by_name: D.me.name, set_at: D.iso(D.now) };
    return { customer_id: params.id, branch_id: body.branch_id, credit_limit: body.credit_limit };
  });
  // Sales on account to confirm (A545): awaiting / disputed; the owner sees every branch, a manager their own.
  const scoped = (q) => X.sales.filter((s) => (D.isOwner ? (!q.branch_id || q.branch_id === 'all' || s.branch_id === q.branch_id) : s.branch_id === D.me.branch_id));
  const counts = (rows) => ({ awaiting: rows.filter((s) => s.state === 'awaiting').length, awaiting_amount: r2(rows.filter((s) => s.state === 'awaiting').reduce((a, s) => a + s.amount, 0)),
    disputed: rows.filter((s) => s.state === 'disputed').length, disputed_amount: r2(rows.filter((s) => s.state === 'disputed').reduce((a, s) => a + s.amount, 0)) });
  const sentence = (n) => (n > 0 ? `${n} credit sale${n === 1 ? '' : 's'} await${n === 1 ? 's' : ''} a manager's confirmation` : '');
  r('GET', '/api/credit/sales', ({ q }) => {
    const states = q.state === 'all' ? ['awaiting', 'confirmed', 'disputed'] : ['awaiting', 'confirmed', 'disputed'].includes(q.state) ? [q.state] : ['awaiting', 'disputed'];
    const all = scoped(q); const c = counts(all);
    const rows = all.filter((s) => states.includes(s.state)).sort((a, b) => b.sold_at.localeCompare(a.sold_at)).map((s) => ({
      order_id: s.order_id, order_number: s.order_number, branch_id: s.branch_id, branch_name: branchName(s.branch_id), customer_id: s.customer_id,
      customer_name: (byId(D.customers, s.customer_id) || {}).name || null, amount: s.amount, state: s.state, source: s.source, over_limit: s.over_limit,
      cashier_name: userName(s.cashier_id), approved_by_name: userName(s.approved_at_sale_by), decided_by_name: s.decided_by_name || userName(s.decided_by),
      decided_at: s.decided_at, dispute_reason: s.dispute_reason, sold_at: s.sold_at }));
    return { rows, counts: c, notice: sentence(c.awaiting) };
  });
  r('GET', '/api/credit/sales/count', ({ q }) => { const c = counts(scoped(q)); return { ...c, notice: sentence(c.awaiting) }; });
  const decide = (state) => ({ params, body }) => {
    const s = X.sales.find((x) => x.order_id === params.orderId); if (!s) return status(404, { error: 'Sale not found' });
    s.state = state; s.decided_by = D.me.id; s.decided_by_name = D.me.name; s.decided_at = D.iso(D.now); s.dispute_reason = state === 'disputed' ? String(body.reason || '') : null;
    return { order_id: s.order_id, state: s.state, decided_by_name: s.decided_by_name, decided_at: s.decided_at, dispute_reason: s.dispute_reason };
  };
  r('POST', '/api/credit/sales/:orderId/confirm', decide('confirmed'));
  r('POST', '/api/credit/sales/:orderId/dispute', decide('disputed'));

  // ── Attendance (A599): punches from the attendance device, the report, people, shifts, devices ────────────────────
  if (!X.att) {
    const A = X.att = { people: [], punches: [], shifts: [], pins: {}, devices: [], deviceUsers: [], seq: 0 };
    const morning = (bid) => `as-${bid}-m`; const evening = (bid) => `as-${bid}-e`;
    D.branches.forEach((b) => {
      A.shifts.push({ id: morning(b.id), branch_id: b.id, name: 'Morning', start_min: 7 * 60, end_min: 16 * 60, grace_min: 10, active: true });
      A.shifts.push({ id: evening(b.id), branch_id: b.id, name: 'Evening', start_min: 13 * 60, end_min: 22 * 60, grace_min: 10, active: true });
      A.devices.push({ id: `ad-${b.id}`, branch_id: b.id, name: `${b.name} entrance`, ip: b.id === 'br-1' ? '192.168.1.201' : '192.168.0.201', port: 4370,
        serial: `CKJW2${b.id === 'br-1' ? '30' : '41'}560${b.id === 'br-1' ? 12 : 87}`, model: 'ZKTeco K40', firmware: 'Ver 6.60 Apr 2023',
        last_pull_at: D.iso(new Date(D.now - 4 * 60000)), last_error: null, last_error_at: null, clock_drift_s: 2, users_on_device: 0, punches_on_device: 0,
        created_at: D.iso(D.at(120, 10, 0)), comm_key_set: false, pending_actions: 0, failed_actions: 0 });
    });
    let no = 0;
    const staff = D.users.filter((u) => u.id !== 'u-owner');
    staff.forEach((u) => A.people.push({ id: 'ap-' + u.id, business_id: D.BIZ, branch_id: u.branch_id, user_id: u.id, name: u.name, attendance_no: ++no, active: true }));
    const guard = D.food ? 'Baraka (security)' : 'Juma (cleaner)';
    A.people.push({ id: 'ap-extra', business_id: D.BIZ, branch_id: 'br-1', user_id: null, name: guard, attendance_no: ++no, active: true });
    // Pinned shifts: the second cashier and the kitchen / store people work evenings at the main branch.
    A.people.forEach((p, i) => { A.pins[p.id] = ['u-cashier2', 'u-waiter', 'u-stock'].includes(p.user_id) ? evening(p.branch_id) : morning(p.branch_id); });
    A.devices.forEach((d) => { d.users_on_device = A.people.filter((p) => p.branch_id === d.branch_id).length; });
    // Punches: six days a week each, in near the shift's start (a few late), out near its end; two missed punch-outs.
    const RA = rng(D.biz === 'hotels' ? 515 : 616);
    A.people.forEach((p, pi) => {
      const sh = A.shifts.find((s) => s.id === A.pins[p.id]); const off = pi % 7;
      for (let day = 35; day >= 0; day--) {
        const dow = D.at(day, 12, 0).getDay(); if (dow === off) continue;
        let inMin = sh.start_min - 12 + Math.floor(RA() * 20); if (RA() < 0.1) inMin = sh.start_min + 15 + Math.floor(RA() * 35);
        const outMin = sh.end_min - 5 + Math.floor(RA() * 35);
        const tin = D.at(day, Math.floor(inMin / 60), inMin % 60); const tout = D.at(day, Math.floor(outMin / 60), outMin % 60);
        if (tin > D.now) continue;
        const dev = `ad-${p.branch_id}`;
        A.punches.push({ id: `pu-${++A.seq}`, person_id: p.id, staff_id: p.user_id, branch_id: p.branch_id, recorded_at: D.iso(tin), source: 'device', device_id: dev, reason: null, created_by: null, corrects_id: null, voided_at: null, created_at: D.iso(tin) });
        const missed = (pi === 2 && day === 9) || (pi === 4 && day === [3, 2, 4, 1].find((d) => D.at(d, 12, 0).getDay() !== off));
        if (tout <= D.now && !missed) A.punches.push({ id: `pu-${++A.seq}`, person_id: p.id, staff_id: p.user_id, branch_id: p.branch_id, recorded_at: D.iso(tout), source: 'device', device_id: dev, reason: null, created_by: null, corrects_id: null, voided_at: null, created_at: D.iso(tout) });
        if (tout > D.now) A.punches.pop();   // today's evening people are still at work: their day is not in yet
      }
    });
    // One correction: a manager added a forgotten punch-out last week.
    // (on a day they worked: their device punch-out that day is the one the correction stands in for)
    const p0 = A.people[1]; const sameDay = (x, day) => x.person_id === p0.id && D.ymd(new Date(x.recorded_at)) === D.ymd(D.at(day, 12, 0));
    const fixDay = [6, 7, 8, 5].find((day) => A.punches.filter((x) => sameDay(x, day)).length === 2);
    if (fixDay !== undefined) {
      const out = A.punches.filter((x) => sameDay(x, fixDay))[1]; A.punches.splice(A.punches.indexOf(out), 1);
      const fixAt = D.at(fixDay, 16, 5);
      A.punches.push({ id: `pu-${++A.seq}`, person_id: p0.id, staff_id: p0.user_id, branch_id: p0.branch_id, recorded_at: D.iso(fixAt), source: 'correction', device_id: null,
        reason: 'Forgot to punch out - seen on CCTV', created_by: 'u-manager', corrects_id: null, voided_at: null, created_at: D.iso(D.at(fixDay - 1, 9, 30)) });
    }
    // A number on the device nobody in ZapTill has yet (a new person enrolled on the device): "Not matched".
    A.deviceUsers.push({ device_id: 'ad-br-1', device_user_id: String(no + 1), name: D.food ? 'Rehema' : 'Atieno', privilege: 0 });
    for (let day = 4; day >= 0; day--) { const t = D.at(day, 7, 4 + day); if (t < D.now) A.punches.push({ id: `pu-${++A.seq}`, person_id: null, staff_id: null, branch_id: 'br-1', recorded_at: D.iso(t), source: 'device', device_id: 'ad-br-1', attendance_no: no + 1, device_user_id: String(no + 1), reason: null, created_by: null, corrects_id: null, voided_at: null, created_at: D.iso(t) }); }
    A.devices[0].punches_on_device = A.punches.filter((x) => x.device_id === 'ad-br-1').length;
    if (A.devices[1]) A.devices[1].punches_on_device = A.punches.filter((x) => x.device_id === 'ad-br-2').length;
  }
  const A = X.att;
  const rateOf = { Manager: 450, Cashier: 250, Waiter: 220, Kitchen: 280, Storekeeper: 240 };
  const datesBetween = (from, to) => { const out = []; const d = new Date(from + 'T12:00:00'); const end = new Date(to + 'T12:00:00'); while (d <= end && out.length < 400) { out.push(D.ymd(d)); d.setDate(d.getDate() + 1); } return out; };
  const scopeOk = (q, bid) => (!q.branch_id || q.branch_id === 'all' ? (D.isOwner || bid === D.me.branch_id) : bid === q.branch_id);
  const shiftOut = (s) => ({ id: s.id, branch_id: s.branch_id, name: s.name, start_min: s.start_min, end_min: s.end_min, grace_min: s.grace_min });
  const userOf = (id) => D.users.find((u) => u.id === id);
  // One person's days in the period: punches by date, in / out in turn, an odd last punch a missing punch-out.
  const period = (p, from, to) => {
    const sh = A.shifts.find((s) => s.id === A.pins[p.id] && s.active);
    const mine = A.punches.filter((x) => x.person_id === p.id).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    const byDate = new Map();
    mine.forEach((x) => { const d = D.ymd(new Date(x.recorded_at)); if (d < from || d > to) return; (byDate.get(d) || byDate.set(d, []).get(d)).push(x); });
    const days = [];
    for (const [date, all] of [...byDate.entries()].sort()) {
      const ps = all.filter((x) => !x.voided_at);
      const corrections = all.filter((x) => x.source === 'correction' || x.voided_at).map((x) => x.source === 'correction'
        ? { id: x.id, kind: x.corrects_id ? 'moved' : 'added', at: x.recorded_at, was: null, reason: x.reason, byName: userName(x.created_by), when: x.created_at }
        : { id: x.id, kind: 'removed', at: null, was: x.recorded_at, reason: x.void_reason, byName: userName(x.voided_by), when: x.voided_at });
      const shifts = []; let minutes = 0; let missingOut = false;
      for (let i = 0; i < ps.length; i += 2) {
        const a = ps[i], b = ps[i + 1];
        if (!b) { shifts.push({ in: a.recorded_at, out: null, minutes: 0, long: false, inId: a.id, outId: null }); missingOut = true; continue; }
        const m = Math.round((Date.parse(b.recorded_at) - Date.parse(a.recorded_at)) / 60000); minutes += m;
        shifts.push({ in: a.recorded_at, out: b.recorded_at, minutes: m, long: m > 12 * 60, inId: a.id, outId: b.id });
      }
      const firstIn = ps[0] ? ps[0].recorded_at : null; const lastOut = shifts.length && shifts[shifts.length - 1].out ? shifts[shifts.length - 1].out : null;
      let lateMin = 0;
      if (sh && firstIn) { const t = new Date(firstIn); const m = t.getHours() * 60 + t.getMinutes(); if (m > sh.start_min + sh.grace_min) lateMin = m - sh.start_min; }
      days.push({ date, firstIn, lastOut, hours: r2(minutes / 60), minutes, shifts, missingOut, long: shifts.some((s) => s.long), corrections,
        shift: sh ? { id: sh.id, name: sh.name, start_min: sh.start_min, end_min: sh.end_min } : null, lateMin });
    }
    const worked = days.filter((d) => d.minutes > 0);
    const mins = days.reduce((a, d) => a + d.minutes, 0);
    const totals = { minutes: mins, hours: r2(mins / 60), daysWorked: worked.length, avgHours: worked.length ? r2(mins / 60 / worked.length) : 0,
      missedOuts: days.filter((d) => d.missingOut).length, corrections: days.reduce((a, d) => a + d.corrections.length, 0), longShifts: days.reduce((a, d) => a + d.shifts.filter((s) => s.long).length, 0),
      lateDays: days.filter((d) => d.lateMin > 0).length, lateMinutes: days.reduce((a, d) => a + d.lateMin, 0) };
    return { days, totals };
  };
  r('GET', '/api/attendance/access', () => ({ enabled: true, view: true, edit: true, devices: true, pay: D.isOwner }));
  r('GET', '/api/attendance/report', ({ q }) => {
    const from = q.from || D.ymd(D.now); const to = q.to || from; const pay = D.isOwner;
    const out = [];
    for (const p of A.people) {
      if (!scopeOk(q, p.branch_id)) continue;
      const u = p.user_id ? userOf(p.user_id) : null;
      const per = period(p, from, to);
      if (!per.days.length && !p.active) continue;
      const daily = {}; per.days.forEach((d) => { if (d.hours) daily[d.date] = d.hours; });
      const row = { key: `p:${p.id}`, person_id: p.id, user_id: p.user_id, name: u ? u.name : p.name, attendance_no: p.attendance_no, attendance_only: !p.user_id,
        active: p.active, branch_id: p.branch_id, branch_name: branchName(p.branch_id), totals: per.totals, daily, missing: per.days.filter((d) => d.missingOut).map((d) => d.date),
        late: per.days.filter((d) => d.lateMin > 0).map((d) => d.date), shift_id: A.pins[p.id] || null };
      if (pay) { const rate = u ? (u.hourly_rate ?? rateOf[u.role_name] ?? null) : 200; row.hourly_rate = rate; row.pay = rate ? Math.round(per.totals.hours * rate * 100) / 100 : null; }
      if (q.person && (q.person === row.key || q.person === p.id || q.person === p.user_id)) row.days = per.days;
      out.push(row);
    }
    out.sort((a, b) => b.totals.hours - a.totals.hours || a.name.localeCompare(b.name));
    const team = { hours: r2(out.reduce((s, x) => s + x.totals.hours, 0)), people: out.filter((x) => x.totals.daysWorked > 0).length,
      missedOuts: out.reduce((s, x) => s + x.totals.missedOuts, 0), corrections: out.reduce((s, x) => s + x.totals.corrections, 0),
      lateDays: out.reduce((s, x) => s + x.totals.lateDays, 0), lateMinutes: out.reduce((s, x) => s + x.totals.lateMinutes, 0) };
    if (pay) team.pay = r2(out.reduce((s, x) => s + (x.pay || 0), 0));
    const one = q.branch_id && q.branch_id !== 'all' ? q.branch_id : null;
    return { from, to, cutoff: 0, dates: datesBetween(from, to), today: D.ymd(D.now), branch_id: one, payVisible: pay, people: out, team,
      shifts: A.shifts.filter((s) => s.active && scopeOk(q, s.branch_id)).map(shiftOut) };
  });
  const nextNumber = () => Math.max(0, ...A.people.map((p) => p.attendance_no), ...A.deviceUsers.map((u) => Number(u.device_user_id) || 0)) + 1;
  r('GET', '/api/attendance/people', ({ q }) => {
    const has = new Set(A.people.map((p) => p.user_id).filter(Boolean));
    return { people: A.people.filter((p) => scopeOk(q, p.branch_id)).sort((a, b) => a.attendance_no - b.attendance_no).map((p) => ({ ...p, attendance_only: !p.user_id, shift_id: A.pins[p.id] || null })),
      staff_without_number: D.users.filter((u) => u.status === 'active' && u.id !== 'u-owner' && !has.has(u.id) && (u.branch_id ? scopeOk(q, u.branch_id) : true)).map((u) => ({ user_id: u.id, name: u.name, branch_id: u.branch_id })),
      next_number: nextNumber() };
  });
  r('POST', '/api/attendance/people', ({ body }) => {
    const u = body.user_id ? userOf(body.user_id) : null;
    const p = { id: 'ap-n' + (++A.seq), business_id: D.BIZ, branch_id: body.branch_id || (u && u.branch_id) || 'br-1', user_id: body.user_id || null, name: u ? u.name : String(body.name || '').trim(), attendance_no: nextNumber(), active: true };
    A.people.push(p); return { person: { ...p, attendance_only: !p.user_id }, assigned: true };
  });
  r('PATCH', '/api/attendance/people/:id', ({ params, body }) => { const p = byId(A.people, params.id); if (!p) return status(404, { error: 'Not found' });
    if (body.active !== undefined) p.active = !!body.active; if (body.attendance_no !== undefined) p.attendance_no = Number(body.attendance_no); if (body.name) p.name = body.name;
    return { ...p, attendance_only: !p.user_id }; });
  r('PUT', '/api/attendance/people/:id/shift', ({ params, body }) => { A.pins[params.id] = body.shift_id || null; return { person_id: params.id, shift_id: body.shift_id || null }; });
  r('GET', '/api/attendance/shifts', ({ q }) => ({ shifts: A.shifts.filter((s) => s.active && scopeOk(q, s.branch_id)).map(shiftOut) }));
  r('POST', '/api/attendance/shifts', ({ body }) => { const s = { id: 'as-n' + (++A.seq), branch_id: body.branch_id, name: body.name, start_min: Number(body.start_min), end_min: Number(body.end_min), grace_min: Number(body.grace_min ?? 10), active: true };
    A.shifts.push(s); return shiftOut(s); });
  r('PATCH', '/api/attendance/shifts/:id', ({ params, body }) => { const s = byId(A.shifts, params.id); if (!s) return status(404, { error: 'Not found' });
    for (const k of ['name', 'start_min', 'end_min', 'grace_min']) if (body[k] !== undefined) s[k] = k === 'name' ? body[k] : Number(body[k]); return shiftOut(s); });
  r('DELETE', '/api/attendance/shifts/:id', ({ params }) => { const s = byId(A.shifts, params.id); if (s) s.active = false; return { ended: params.id }; });
  r('POST', '/api/attendance/shifts/copy', ({ body }) => { const from = A.shifts.filter((s) => s.active && s.branch_id === body.from_branch_id);
    from.forEach((s) => A.shifts.push({ ...s, id: 'as-n' + (++A.seq), branch_id: body.to_branch_id })); return { copied: from.length }; });
  r('GET', '/api/attendance/unmatched', ({ q }) => {
    const groups = new Map();
    A.punches.filter((x) => !x.person_id && x.source === 'device' && !x.voided_at && scopeOk(q, x.branch_id)).forEach((x) => {
      const g = groups.get(x.device_user_id) || { device_user_id: x.device_user_id, attendance_no: x.attendance_no, punches: 0, first: x.recorded_at, last: x.recorded_at, devices: [],
        name_on_device: (A.deviceUsers.find((u) => u.device_user_id === x.device_user_id) || {}).name || null };
      g.punches++; if (x.recorded_at < g.first) g.first = x.recorded_at; if (x.recorded_at > g.last) g.last = x.recorded_at;
      const dn = (byId(A.devices, x.device_id) || {}).name; if (dn && !g.devices.includes(dn)) g.devices.push(dn);
      groups.set(x.device_user_id, g);
    });
    return { unmatched: [...groups.values()].sort((a, b) => (b.last > a.last ? 1 : -1)) };
  });
  const link = ({ body }) => {
    const u = body.user_id ? userOf(body.user_id) : null; const n = Number(body.device_user_id);
    const p = { id: 'ap-n' + (++A.seq), business_id: D.BIZ, branch_id: body.branch_id || 'br-1', user_id: body.user_id || null, name: u ? u.name : String(body.name || (A.deviceUsers.find((x) => x.device_user_id === body.device_user_id) || {}).name || 'New person'), attendance_no: n, active: true };
    A.people.push(p); A.pins[p.id] = `as-${p.branch_id}-m`;
    A.punches.forEach((x) => { if (!x.person_id && x.device_user_id === body.device_user_id) { x.person_id = p.id; x.staff_id = p.user_id; } });
    A.deviceUsers = A.deviceUsers.filter((x) => x.device_user_id !== body.device_user_id);
    return { person: { ...p, attendance_only: !p.user_id }, linked: true };
  };
  r('POST', '/api/attendance/unmatched/link', link);
  r('POST', '/api/attendance/device-users/link', link);
  r('GET', '/api/attendance/device-users', ({ q }) => {
    const taken = new Set(A.people.map((p) => String(p.attendance_no)));
    return { new_on_device: A.deviceUsers.filter((u) => !taken.has(u.device_user_id) && scopeOk(q, (byId(A.devices, u.device_id) || {}).branch_id)).map((u) => ({
      device_user_id: u.device_user_id, name: u.name, privilege: u.privilege, uid: null, device_id: u.device_id, device_name: (byId(A.devices, u.device_id) || {}).name || null, admin: !!u.privilege, linkable: true })), clashes: [] };
  });
  r('GET', '/api/attendance/punches', ({ q }) => ({ punches: A.punches.filter((x) => (x.person_id === q.person_id || (q.person && (x.person_id === q.person || `p:${x.person_id}` === q.person)) || x.staff_id === q.user_id) && D.ymd(new Date(x.recorded_at)) === q.date)
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)).map((x) => ({ id: x.id, recorded_at: x.recorded_at, source: x.source, reason: x.reason, voided_at: x.voided_at || null, void_reason: x.void_reason || null })) }));
  r('POST', '/api/attendance/punches', ({ body }) => {
    const pid = body.person_id || (A.people.find((p) => p.user_id === body.user_id) || {}).id;
    const x = { id: `pu-${++A.seq}`, person_id: pid, staff_id: body.user_id || null, branch_id: (byId(A.people, pid) || {}).branch_id, recorded_at: body.at, source: 'correction', device_id: null,
      reason: body.reason, created_by: D.me.id, corrects_id: null, voided_at: null, created_at: D.iso(D.now) };
    A.punches.push(x); return x;
  });
  r('POST', '/api/attendance/punches/:id/move', ({ params, body }) => { const old = byId(A.punches, params.id); if (!old) return status(404, { error: 'Not found' });
    old.voided_at = D.iso(D.now); old.voided_by = D.me.id; old.void_reason = body.reason;
    const x = { ...old, id: `pu-${++A.seq}`, recorded_at: body.at, source: 'correction', reason: body.reason, created_by: D.me.id, corrects_id: old.id, voided_at: null, created_at: D.iso(D.now) };
    A.punches.push(x); return x; });
  r('POST', '/api/attendance/punches/:id/remove', ({ params, body }) => { const x = byId(A.punches, params.id); if (x) { x.voided_at = D.iso(D.now); x.voided_by = D.me.id; x.void_reason = body.reason; } return { ok: true, id: params.id }; });
  r('GET', '/api/attendance/devices', ({ q }) => ({ devices: A.devices.filter((d) => scopeOk(q, d.branch_id)) }));
  r('POST', '/api/attendance/devices', ({ body }) => { const d = { id: 'ad-n' + (++A.seq), branch_id: body.branch_id, name: body.name, ip: body.ip, port: Number(body.port) || 4370, serial: null, model: null, firmware: null,
    last_pull_at: null, last_error: null, last_error_at: null, clock_drift_s: null, users_on_device: null, punches_on_device: null, created_at: D.iso(D.now), comm_key_set: Number(body.comm_key) > 0, pending_actions: 0, failed_actions: 0 };
    A.devices.push(d); return { ...d, queued: 0 }; });
  r('PATCH', '/api/attendance/devices/:id', ({ params, body }) => Object.assign(byId(A.devices, params.id) || {}, body));
  r('DELETE', '/api/attendance/devices/:id', ({ params }) => { A.devices = A.devices.filter((d) => d.id !== params.id); return { ok: true }; });

  // ── Reservations and the waitlist (restaurants) ────────────────────────────────────────────────────────────────────
  if (!X.res) {
    X.res = { list: [], wait: [], seq: 0 };
    if (D.food) {
      const tbl = (n) => D.tables.find((t) => t.name === n);
      const book = (day, time, name, phone, size, table, notes, st) => X.res.list.push({ id: 'rs' + (++X.res.seq), business_id: D.BIZ, branch_id: 'br-1', table_id: table ? tbl(table).id : null,
        guest_name: name, guest_phone: phone, party_size: size, reserved_date: D.ymd(D.at(day, 12, 0)), reserved_time: time + ':00', notes, status: st,
        created_at: D.iso(D.at(day + 2, 11, 0)), updated_at: D.iso(D.at(day + 2, 11, 0)) });
      book(0, '12:30', 'Grace Wambui', '0712 345 678', 4, 'T3', null, 'completed');
      book(0, '13:00', 'Acme Offices', '0722 000 111', 8, 'T7', 'Team lunch, one vegetarian', 'completed');
      book(0, '14:00', 'Peter Kariuki', '0723 456 789', 2, 'T2', null, 'no_show');
      book(0, '16:00', 'Faith Njoroge', '0745 120 776', 3, 'T5', null, 'seated');
      book(0, '18:30', 'Brian Otieno', '0710 882 004', 2, 'T1', 'Anniversary - a quiet corner', 'confirmed');
      book(0, '19:00', 'Zawadi Events', '0720 919 191', 8, 'T8', 'Birthday cake brought in', 'confirmed');
      book(0, '19:30', 'Samuel Kiprono', '0768 301 552', 4, 'T4', null, 'confirmed');
      book(0, '20:00', 'Lucy Chebet', '0713 002 845', 2, null, null, 'confirmed');
      book(-1, '13:00', 'Kilimani Tutors Ltd', '0733 410 900', 6, 'T7', null, 'confirmed');
      book(-1, '19:00', 'Daniel Mutua', '0722 609 318', 4, 'T3', null, 'confirmed');
      const w = (name, phone, size, wait, mins, notes) => X.res.wait.push({ id: 'wl' + (++X.res.seq), business_id: D.BIZ, branch_id: 'br-1', guest_name: name, guest_phone: phone,
        party_size: size, estimated_wait: wait, added_at: D.iso(new Date(D.now - mins * 60000)), status: 'waiting', notes, seated_at: null });
      w('Hassan Abdi', '0726 660 412', 2, 10, 6, null);
      w('Mercy Wairimu', '0729 774 013', 5, 20, 3, 'Needs a high chair');
    }
  }
  const resOut = (x) => ({ ...x, tables: x.table_id ? (({ name, capacity }) => ({ name, capacity }))(byId(D.tables, x.table_id) || {}) : null });
  r('GET', '/api/reservations', ({ q }) => X.res.list.filter((x) => (!q.branch_id || q.branch_id === 'all' || x.branch_id === q.branch_id) && x.reserved_date === (q.date || D.ymd(D.now)))
    .sort((a, b) => a.reserved_time.localeCompare(b.reserved_time)).map(resOut));
  r('POST', '/api/reservations', ({ body }) => {
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (!String(body.guest_name || '').trim()) return status(400, { error: 'guest_name is required' });
    const x = { id: 'rs' + (++X.res.seq), business_id: D.BIZ, branch_id: body.branch_id, table_id: body.table_id || null, guest_name: body.guest_name.trim(), guest_phone: (body.guest_phone || '').trim() || null,
      party_size: Number(body.party_size || 2), reserved_date: body.reserved_date, reserved_time: String(body.reserved_time).length === 5 ? body.reserved_time + ':00' : body.reserved_time,
      notes: (body.notes || '').trim() || null, status: 'confirmed', created_at: D.iso(D.now), updated_at: D.iso(D.now) };
    X.res.list.push(x); return resOut(x);
  });
  r('PATCH', '/api/reservations/:id', ({ params, body }) => { const x = byId(X.res.list, params.id); if (!x) return status(404, { error: 'Reservation not found' });
    for (const k of ['guest_name', 'guest_phone', 'party_size', 'reserved_date', 'reserved_time', 'table_id', 'notes', 'status']) if (body[k] !== undefined) x[k] = body[k];
    x.updated_at = D.iso(D.now); return resOut(x); });
  r('DELETE', '/api/reservations/:id', ({ params }) => { const x = byId(X.res.list, params.id); if (x) x.status = 'cancelled'; return {}; });
  r('GET', '/api/reservations/waitlist', ({ q }) => X.res.wait.filter((x) => x.status === 'waiting' && (!q.branch_id || q.branch_id === 'all' || x.branch_id === q.branch_id)).sort((a, b) => a.added_at.localeCompare(b.added_at)));
  r('POST', '/api/reservations/waitlist', ({ body }) => {
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (!String(body.guest_name || '').trim()) return status(400, { error: 'guest_name is required' });
    const x = { id: 'wl' + (++X.res.seq), business_id: D.BIZ, branch_id: body.branch_id, guest_name: body.guest_name.trim(), guest_phone: (body.guest_phone || '').trim() || null,
      party_size: Number(body.party_size || 2), estimated_wait: body.estimated_wait ? Number(body.estimated_wait) : null, added_at: D.iso(D.now), status: 'waiting', notes: (body.notes || '').trim() || null, seated_at: null };
    X.res.wait.push(x); return x;
  });
  r('PATCH', '/api/reservations/waitlist/:id', ({ params, body }) => { const x = byId(X.res.wait, params.id); if (!x) return status(404, { error: 'Waitlist entry not found' });
    if (body.status !== undefined) x.status = body.status; if (body.estimated_wait !== undefined) x.estimated_wait = Number(body.estimated_wait); if (body.notes !== undefined) x.notes = body.notes;
    if (body.status === 'seated') x.seated_at = D.iso(D.now); return x; });

  // ── Kitchen display: the owner's token (Settings › Devices › Kitchen display) and the branch's tickets ───────────────
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  r('POST', '/api/kitchen/kds-token', ({ body }) => {
    if (!D.isOwner) return status(403, { error: 'Only an owner can create a KDS token' });
    const b = byId(D.branches, body.branch_id); if (!b) return status(404, { error: 'Branch not found' });
    // a JWT the KDS screen reads its branch from (header.payload.signature; the payload is plain base64 for atob)
    const payload = Buffer.from(JSON.stringify({ businessId: D.BIZ, branchId: b.id, isOwner: false, surface: 'kds', permissionKeys: [], kdsVersion: 3 })).toString('base64').replace(/=+$/, '');
    return { token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${payload}.kdsdemo${b.code}`, branchId: b.id, branchName: b.name };
  });
  if (!X.kds) {
    X.kds = [];
    const kitchenCats = new Set(D.categories.filter((c) => c.is_kitchen).map((c) => c.id));
    const isKitchen = (pid) => { const p = byId(D.products, pid); return p && kitchenCats.has(p.category_id); };
    D.branches.forEach((b) => {
      const today = D.orders.filter((o) => o.branch_id === b.id && o.status === 'completed' && D.ymd(new Date(o.created_at)) === D.ymd(D.now) && o.order_type !== 'delivery')
        .sort((a, c) => c.created_at.localeCompare(a.created_at));
      const picked = today.filter((o) => o.items.some((it) => isKitchen(it.product_id))).slice(0, 7).reverse();
      // the newest are the kitchen's open tickets: 3 new, 2 in progress, 2 ready; their times fall in the last 25 minutes
      picked.forEach((o, i) => {
        const st = i < 2 ? 'ready' : i < 4 ? 'preparing' : 'new';
        const t0 = new Date(D.now - (24 - i * 3.5) * 60000);
        X.kds.push({ id: 'kt-' + o.id, order_id: o.id, branch_id: b.id, station: 'kitchen', status: st, created_at: D.iso(t0),
          preparing_at: st !== 'new' ? D.iso(new Date(t0.getTime() + 2 * 60000)) : null, ready_at: st === 'ready' ? D.iso(new Date(t0.getTime() + 11 * 60000)) : null, collected_at: null,
          orders: { order_number: o.order_number, order_type: o.order_type, notes: i === 5 ? 'Customer in a hurry' : null,
            order_items: o.items.filter((it) => isKitchen(it.product_id)).map((it, j) => ({ product_name: it.product_name, quantity: it.quantity,
              notes: i === 4 && j === 0 ? 'Well done' : null, course: null, fire_status: 'fired',
              order_item_variants: (D.variantGroups.find((g) => g.product_id === it.product_id) ? [{ variant_group_name: D.variantGroups.find((g) => g.product_id === it.product_id).name,
                variant_option_name: D.variantGroups.find((g) => g.product_id === it.product_id).variant_options[0].name }] : []),
              order_item_modifiers: [] })) } });
      });
    });
  }
  r('GET', '/api/kitchen/tickets', ({ q }) => X.kds.filter((t) => t.branch_id === q.branch_id && t.status !== 'collected').map(({ branch_id, ...t }) => t));
  r('PATCH', '/api/kitchen/tickets/:id/status', ({ params, body }) => {
    const t = byId(X.kds, params.id); if (!t) return status(404, { error: 'Ticket not found' });
    t.status = body.status; t[{ preparing: 'preparing_at', ready: 'ready_at', collected: 'collected_at' }[body.status]] = D.iso(new Date());
    return { id: t.id, status: t.status };
  });
};
