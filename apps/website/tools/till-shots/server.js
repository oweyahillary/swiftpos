// The demo business's BRANCH SERVER: the office PC (device_role 'node') with two POS joined to it, for the
// "Branch server" training lessons. Loaded after mock.js with EXTRA=server.js; it answers first through window.__EXTRA.
// What it answers has the shapes main/branchClose.ts gives the Close Branch screen (branchCloseOverview: each POS's
// shifts as it reports them, the instructions sent to it, the day's totals by method, what holds the close) and
// main/ipc/node.ts gives the join prompt. The actions change that state the way the POS would, without the 15-second
// wait: a confirmation, a cash in / out, the branch's close, and a POS allowed to join.
//   Scenario (window.__SCENARIO, beside role): server: true, and
//     join: true        a POS (DEMO.joiner: "Terrace" at the restaurant) is asking to join
//     barConfirmed: true    the Bar's shift is closed and confirmed too (everything ready for Close Branch)
//     counterConfirmed: true  the Counter's shift is already confirmed
(() => {
  const D = window.__DATA; const S = D.S; const iso = D.iso; const DEMO = D.DEMO;
  const today = new Date().toISOString().slice(0, 10);
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  // One shift as its POS reports it (PeerShift).
  const shift = (o) => ({ closed_at: null, declared: null, confirmed: null, methods: ['cash', 'mpesa', 'card'], ...o });
  const counter = shift({ id: 'sh-1', cashier_name: DEMO.cashier, opened_at: iso(882), closed_at: iso(6), state: S.counterConfirmed ? 'confirmed' : 'awaiting',
    orders: 53, sales: 34950, by_method: { cash: 12350, mpesa: 18400, card: 4200 }, expected: { cash: 14350, mpesa: 18400, card: 4200 },
    declared: { cash: 14350, mpesa: 18400, card: 4200 },
    cash: { opening_float: 2000, cash_sales: 12350, float_in: 0, float_out: 0, expenses: 0, cashier: 14350 },
    confirmed: S.counterConfirmed ? { by_name: DEMO.manager, at: iso(4), counted: { cash: 14350, mpesa: 18400, card: 4200 } } : null });
  const bar = shift({ id: 'sh-2', cashier_name: DEMO.cashier2, opened_at: iso(400), closed_at: S.barConfirmed ? iso(3) : null, state: S.barConfirmed ? 'confirmed' : 'open',
    orders: 31, sales: 21650, by_method: { cash: 9150, mpesa: 12500 }, expected: { cash: 10150, mpesa: 12500 }, methods: ['cash', 'mpesa'],
    declared: S.barConfirmed ? { cash: 10150, mpesa: 12500 } : null,
    cash: { opening_float: 1000, cash_sales: 9150, float_in: 0, float_out: 0, expenses: 0, cashier: S.barConfirmed ? 10150 : null },
    confirmed: S.barConfirmed ? { by_name: DEMO.manager, at: iso(2), counted: { cash: 10150, mpesa: 12500 } } : null });

  // The POS this server knows (BranchCloseTillView). The server itself sits in the office: no drawer of its own.
  const till = (device_id, is_self, name, code, shifts) => ({ device_id, is_self, last_seen: is_self ? null : iso(0.1), instruction: null, confirms: {}, money: [],
    state: { business_date: today, day_open: true, open_drawer: null, drawers_on_day: shifts.length, cashiers_counted_total: 0, app_version: '1.1.0',
      shifts, clock: new Date().toISOString(), terminal: { name, code } } });
  const tills = [
    till('dev-0', true, 'Office server', 'S1', []),
    till('dev-1', false, DEMO.tills[0], 'T1', [counter]),
    till('dev-2', false, DEMO.tills[1], 'T2', [bar]),
  ];
  const label = (t) => (t.is_self ? 'This terminal (branch server)' : `${t.state.terminal.name} (${t.state.terminal.code})`);
  const sync = () => tills.forEach((t) => {
    const open = t.state.shifts.find((s) => s.state === 'open');
    t.state.open_drawer = open && t.state.day_open ? { cashier_name: open.cashier_name } : null;
  });

  // The day's totals by payment method (branchMethodTotals).
  function totals() {
    const all = tills.flatMap((t) => (t.state.day_open ? t.state.shifts : []));
    const lines = new Map(); const line = (m) => { if (!lines.has(m)) lines.set(m, { method: m, sales: 0, expected: 0, confirmed: 0, variance: 0 }); return lines.get(m); };
    const count = { all: 0, open: 0, awaiting: 0, confirmed: 0, uncounted: 0 }; let orders = 0;
    for (const s of all) {
      count.all++; orders += s.orders; count[s.state === 'closed' ? 'uncounted' : s.state]++;
      for (const [m, v] of Object.entries(s.by_method)) line(m).sales += v;
      for (const [m, v] of Object.entries(s.expected)) line(m).expected += v;
      const c = s.state === 'confirmed' ? s.confirmed?.counted : null;
      if (c) for (const m of new Set([...Object.keys(c), ...Object.keys(s.expected)])) { line(m).confirmed += Number(c[m] ?? 0); line(m).variance += Number(c[m] ?? 0) - Number(s.expected[m] ?? 0); }
    }
    const methods = [...lines.values()].map((l) => ({ method: l.method, sales: r2(l.sales), expected: r2(l.expected), confirmed: r2(l.confirmed), variance: r2(l.variance) }))
      .sort((a, b) => (a.method === 'cash' ? -1 : b.method === 'cash' ? 1 : a.method.localeCompare(b.method)));
    const sum = (k) => r2(methods.reduce((a, l) => a + l[k], 0));
    return { methods, total: { sales: sum('sales'), expected: sum('expected'), confirmed: sum('confirmed'), variance: sum('variance') }, orders, shifts: count };
  }

  // What holds the branch's close (assessBranchClose, every POS connected), in its words.
  function assess() {
    const out = { blockers: [], held: [], without: [], self_drawer: null };
    for (const t of tills) {
      const st = t.state; if (!st.day_open) continue;
      const open = st.shifts.find((s) => s.state === 'open'); const awaiting = st.shifts.filter((s) => s.state === 'awaiting');
      const L = label(t), w = `${awaiting.length} shift${awaiting.length === 1 ? '' : 's'}`, lines = [];
      if (open) lines.push(`${L} still has a drawer open (${open.cashier_name})`);
      if (awaiting.length) lines.push(`${L}: ${w} not confirmed yet`);
      if (!lines.length) continue;
      out.blockers.push(...lines);
      if (t.is_self) continue;
      const what = [open ? `${open.cashier_name}'s drawer open` : '', awaiting.length ? `${w} not confirmed (${awaiting.map((s) => s.cashier_name).join(', ')})` : ''].filter(Boolean).join(' and ');
      const until = [open ? 'that drawer is closed and confirmed' : '', awaiting.length ? `${awaiting.length === 1 ? 'that shift is' : 'those shifts are'} confirmed` : ''].filter(Boolean).join(' and ');
      out.without.push({ device_id: t.device_id, label: L, connected: true, lines, warning: `Close the branch without ${L} — ${L} has ${what}; its cash is not in tonight's totals; ${L}'s day closes when ${until}` });
    }
    return out;
  }

  let joinAsked = !!S.join, moneyId = 0;
  const base = window.__F['config:get'];
  window.__EXTRA = Object.assign(window.__EXTRA || {}, {
    'config:get': () => ({ ...base(), device_role: 'node', device_name: 'Office server', device_id: 'dev-0', terminal_code: `${DEMO.code}-S1` }),
    'config:identity': () => ({ deviceId: 'dev-0', terminalCode: `${DEMO.code}-S1`, deviceName: 'Office server' }),
    // The Overview and the reports: the same branch, read on the server — none of the POS is "this POS" here.
    'manager:branchDay': () => { const d = window.__branchDay(); d.byTill.forEach((x) => { x.this_till = false; }); d.shifts.forEach((x) => { x.this_till = false; }); return d; },
    'manager:reportScope': () => ({ ...window.__F['manager:reportScope'](), tills: window.__F['manager:reportScope']().tills.map((x) => ({ ...x, this_till: false })) }),
    'branchClose:overview': () => { sync(); return JSON.parse(JSON.stringify({ business_date: today, tills, totals: totals(), close: assess() })); },
    'branchClose:confirmShift': ({ device_id, shift_id, counts }) => {
      const s = tills.find((t) => t.device_id === device_id)?.state.shifts.find((x) => x.id === shift_id);
      if (!s) return { ok: false, error: 'No such shift.' };
      s.state = 'confirmed'; s.confirmed = { by_name: DEMO.manager, at: new Date().toISOString(), counted: counts };
      tills.find((t) => t.device_id === device_id).confirms[shift_id] = { status: 'acked', error: null, created_at: new Date().toISOString() };
      return { ok: true, instruction_id: ++moneyId };
    },
    'branchClose:shiftMoney': (req) => {
      const t = tills.find((x) => x.device_id === req.device_id); const s = t?.state.shifts.find((x) => x.id === req.shift_id);
      if (!s) return { ok: false, error: 'No such drawer.' };
      const a = Number(req.amount);
      if (req.kind === 'float_in') { s.cash.float_in += a; s.expected.cash += a; }
      if (req.kind === 'float_out') { s.cash.float_out += a; s.expected.cash -= a; }
      if (req.kind === 'expense' && (req.payment_method ?? 'cash') === 'cash') { s.cash.expenses += a; s.expected.cash -= a; }
      const at = new Date().toISOString();
      t.money.push({ id: ++moneyId, status: 'acked', error: null, created_at: at, delivered_at: at, acked_at: at, shift_id: s.id, kind: req.kind, amount: a, note: req.reason || req.description || null });
      return { ok: true, instruction_id: moneyId };
    },
    'branchClose:closeBranch': () => {
      const results = [];
      for (const t of tills) {
        if (!t.state.day_open) continue;
        const shifts = t.state.shifts; const counted = shifts.reduce((a, s) => a + Number(s.confirmed?.counted?.cash ?? 0), 0);
        const expected = shifts.reduce((a, s) => a + Number(s.expected.cash ?? 0), 0);
        t.state.day_open = false;
        const at = new Date().toISOString();
        t.instruction = { id: ++moneyId, status: 'acked', created_at: at, delivered_at: at, acked_at: at, payload: {},
          ack: { ok: true, summary: { closedDate: today, countedCash: counted, expectedCash: expected, variance: r2(counted - expected) } } };
        results.push({ device_id: t.device_id, ok: true, sent: !t.is_self, self: t.is_self });
      }
      return { ok: true, results };
    },
    'node:joinRequests': () => (joinAsked ? [{ id: 'j-1', name: DEMO.joiner, ip: '192.168.1.24', at: iso(0.2), securityCode: '4827' }] : []),
    'node:answerJoin': ({ allow }) => {
      joinAsked = false;
      if (allow) tills.push(till('dev-3', false, DEMO.joiner, 'T3', []));
      return { ok: true };
    },
  });
})();
