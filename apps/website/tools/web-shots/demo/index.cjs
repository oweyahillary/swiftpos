// Builds the demo business's data as the cloud's tables hold it (rows with the columns of migrations/*.sql), from a
// profile (hotels.cjs: Mama Lishe Grill; minimarts.cjs: Kijani Basket): the business, its branches, people and roles,
// menu, POS, five weeks of sales (orders, their items and payments, shifts) and expenses, customers and suppliers.
// Everything is made from a fixed seed, so every capture shows the same figures. The demo clock is today at 16:30
// (open-web.cjs sets the page's clock to D.now): the day's sales so far, its shifts still open.
//   const D = load('hotels', scenario)   — a fresh copy; the route modules read and change it.
const BIZ = 'biz-1';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, weighted) => { const tot = weighted.reduce((a, [, w]) => a + w, 0); let x = R() * tot; for (const [v, w] of weighted) { if ((x -= w) < 0) return v; } return weighted[0][0]; };

function load(biz, scenario = {}) {
  const P = require(`./${biz}.cjs`);
  const R = rng(biz === 'hotels' ? 1337 : 4242);
  const now = new Date(); now.setHours(16, 30, 0, 0);
  const at = (dayAgo, h, m) => { const d = new Date(now); d.setDate(d.getDate() - dayAgo); d.setHours(h, m, 0, 0); return d; };
  const iso = (d) => d.toISOString();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const created = iso(at(400, 9, 0));
  const food = biz === 'hotels';

  const business = { id: BIZ, name: P.business.name, type: P.business.type, address: P.business.address, phone: P.business.phone, email: P.business.email,
    logo_url: P.business.logo, tax_pin: P.business.tax_pin, vat_rate: 16, ctl_rate: food ? 2 : 0, currency: 'KES', status: 'active', created_at: created, updated_at: created,
    owner_id: 'u-owner', owner_name: P.owner, menu_slug: P.business.menu_slug, qr_ordering: food, etims_onboarded: false, web_access_expires_at: null,
    web_pos_enabled: true, accent: P.business.accent };
  const branches = P.branches.map((b) => ({ business_id: BIZ, phone: P.business.phone, status: 'active', created_at: created, updated_at: created, country: 'Kenya',
    desktop_licensed: true, deploy_mode: 'cloud', web_sync_enabled: true, is_main: !!b.is_main, ...b }));
  const roleNames = [...new Set(P.staff.map((s) => s.role))];
  const roles = [{ id: 'role-owner', name: 'Owner', is_system: true }, ...roleNames.map((n) => ({ id: 'role-' + n.toLowerCase(), name: n, is_system: ['Manager', 'Cashier'].includes(n) }))]
    .map((r) => ({ business_id: BIZ, created_at: created, ...r }));
  const users = [{ id: 'u-owner', name: P.owner, role: 'Owner', branch: null, phone: P.business.phone, email: P.business.email }, ...P.staff].map((s, i) => ({
    id: s.id, business_id: BIZ, name: s.name, email: s.email || null, phone: s.phone, role_id: 'role-' + s.role.toLowerCase(), role_name: s.role, branch_id: s.branch,
    status: 'active', last_active_at: iso(at(i % 3, 9 + i, 5)), created_at: created, updated_at: created, must_change_password: false }));
  const menus = P.menus.map((m, i) => ({ id: m.id, business_id: BIZ, name: m.name, sort_order: i + 1, active: true, status: 'active', created_at: created }));
  const categories = P.categories.map((c, i) => ({ id: c.id, business_id: BIZ, name: c.name, color: c.color || null, icon: null, sort_order: i + 1, status: 'active',
    created_at: created, updated_at: created, super_category: null, is_kitchen: !!c.kitchen, menu_id: c.menu }));
  const products = P.products.map((p, i) => ({ id: p.id, business_id: BIZ, category_id: p.cat, name: p.name, description: null, base_price: p.price, image_url: p.image,
    has_variants: !!p.has_variants, has_modifiers: !!p.has_modifiers, track_stock: p.track_stock ?? false, status: 'active', created_at: created, updated_at: created,
    barcode: p.barcode ?? null, plu_code: p.plu_code ?? null, sold_by: p.sold_by || 'unit', is_fuel: false, cost_price: p.cost, reorder_level: p.track_stock ? 10 : null,
    unit_label: p.unit_label || null, is_combo: false, combo_price: null, tax_type: 'B', is_kitchen: null, sort_order: i + 1,
    categories: { name: P.categories.find((c) => c.id === p.cat).name } }));
  let gid = 0;
  const variantGroups = Object.entries(P.variants).flatMap(([pid, gs]) => gs.map((g) => ({ id: 'vg' + (++gid), product_id: pid, business_id: BIZ, name: g.name, required: true, kind: g.kind,
    sort_order: 0, variant_options: g.options.map(([name, adj], i) => ({ id: `vo${gid}-${i}`, name, price_adjustment: adj, sort_order: i })) })));
  const modifierGroups = Object.entries(P.modifiers).flatMap(([pid, gs]) => gs.map((g) => ({ id: 'mg' + (++gid), product_id: pid, business_id: BIZ, name: g.name, min_select: 0, max_select: null,
    modifier_options: g.options.map(([name, price], i) => ({ id: `mo${gid}-${i}`, name, price, sort_order: i })) })));
  const tables = Array.from({ length: P.tables }, (_, i) => ({ id: 't' + (i + 1), branch_id: 'br-1', business_id: BIZ, name: 'T' + (i + 1), capacity: i < 6 ? 4 : 8, sort_order: i + 1,
    status: [1, 4].includes(i) ? 'occupied' : 'available', zone: i < 6 ? 'Inside' : 'Terrace', created_at: created }));
  const devices = branches.flatMap((b) => (P.tills[b.id] || []).map((name, i) => ({ id: `dev-${b.id}-${i + 1}`, business_id: BIZ, branch_id: b.id, name, label: name,
    terminal_code: `${b.code}-T${i + 1}`, kind: 'desktop', status: 'active', app_version: '1.1.0', last_seen_at: iso(new Date(now - 60000 * (i + 1))), created_at: created })));

  // Five weeks of sales. A branch's POS each run one shift a day (07:00 to 22:00); today's are still open.
  const orders = []; const shifts = []; const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  const cashiersOf = (bid) => users.filter((u) => u.branch_id === bid && ['Cashier'].includes(u.role_name));
  let num = { 'br-1': 9000, 'br-2': 4000 };
  for (let day = 35; day >= 0; day--) {
    for (const b of branches) {
      const tills = devices.filter((d) => d.branch_id === b.id); const cs = cashiersOf(b.id);
      const dow = at(day, 12, 0).getDay(); const busy = (dow === 5 || dow === 6 ? 1.35 : dow === 0 ? 1.15 : 1) * (b.id === 'br-1' ? 1 : 0.55);
      tills.forEach((t, ti) => {
        const cashier = cs[ti % cs.length] || users.find((u) => u.branch_id === b.id);
        const open = day === 0;
        const sh = { id: `sh-${b.id}-${day}-${ti}`, business_id: BIZ, branch_id: b.id, cashier_id: cashier.id, cashier_name: cashier.name, device_id: t.id, till_name: t.name,
          opened_at: iso(at(day, 7, 2 + ti * 5)), closed_at: open ? null : iso(at(day, 22, 5 + ti * 3)), status: open ? 'open' : 'closed', opening_float: ti ? 1000 : 2000,
          closing_float: null, expected_cash: 0, cash_variance: open ? null : 0, notes: null, created_at: iso(at(day, 7, 2)), updated_at: iso(at(day, 22, 5)),
          confirmed_by: open ? null : 'u-manager', confirmed_at: open ? null : iso(at(day, 22, 20)) };
        const n = Math.round((food ? 34 : 70) * busy * (0.85 + R() * 0.3) / Math.max(1, tills.length - 0.4));
        let cash = 0;
        for (let k = 0; k < n; k++) {
          const h = pick(R, food ? [[8, 2], [9, 2], [10, 2], [11, 3], [12, 6], [13, 7], [14, 4], [15, 3], [16, 3], [17, 4], [18, 6], [19, 7], [20, 6], [21, 3]]
            : [[7, 4], [8, 5], [9, 4], [10, 4], [11, 4], [12, 5], [13, 5], [14, 4], [15, 4], [16, 5], [17, 7], [18, 8], [19, 7], [20, 4], [21, 2]]);
          const when = at(day, h, Math.floor(R() * 60)); if (when > now) continue;
          const lines = []; const count = 1 + Math.floor(R() * (food ? 4 : 5));
          for (let j = 0; j < count; j++) {
            const p = productById[pick(R, P.basket)]; const q = p.sold_by === 'weight' ? Math.round((0.3 + R() * 1.5) * 1000) / 1000 : 1 + (R() < 0.2 ? 1 : 0);
            const ex = lines.find((l) => l.product_id === p.id && p.sold_by !== 'weight'); if (ex) { ex.quantity += q; ex.subtotal = ex.unit_price * ex.quantity; continue; }
            lines.push({ product_id: p.id, product_name: p.name, category_name: p.categories.name, unit_price: p.base_price, quantity: q, subtotal: Math.round(p.base_price * q) });
          }
          const total = lines.reduce((a, l) => a + l.subtotal, 0);
          const type = pick(R, P.orderTypes); const glovo = type === 'delivery';
          const method = glovo ? 'glovo' : pick(R, [['mpesa', 56], ['cash', 34], ['card', food ? 10 : 6]]);
          const id = `o-${b.id}-${++num[b.id]}`; const st = R() < 0.012 ? 'voided' : 'completed';
          if (method === 'cash' && st === 'completed') cash += total;
          orders.push({ id, business_id: BIZ, branch_id: b.id, customer_id: null, order_number: `${b.code}-${String(num[b.id]).padStart(4, '0')}`, order_type: type,
            table_number: type === 'dine_in' ? 'T' + (1 + Math.floor(R() * 8)) : null, customer_name: null, customer_phone: null, status: st,
            subtotal: total, vat_amount: Math.round(total * 16 / 116 * 100) / 100, discount_amount: 0, total, cashier_id: cashier.id, cashier_name: cashier.name,
            created_at: iso(when), updated_at: iso(when), sync_status: 'synced', shift_id: sh.id, device_id: t.id, till_name: t.name, delivery_person: glovo ? 'Glovo' : null,
            covers: type === 'dine_in' ? 1 + Math.floor(R() * 4) : null, tip_amount: 0, void_reason: st === 'voided' ? 'Wrong items ordered' : null,
            items: lines.map((l, j) => ({ id: `${id}-i${j}`, order_id: id, created_at: iso(when), ...l })),
            payments: [{ id: `${id}-p`, order_id: id, business_id: BIZ, branch_id: b.id, method, amount: total, reference: method === 'mpesa' ? 'S' + Math.floor(R() * 1e9).toString(36).toUpperCase().padEnd(9, 'K') : null, status: 'completed', created_at: iso(when) }] });
        }
        sh.expected_cash = sh.opening_float + cash; sh.closing_float = open ? null : sh.expected_cash;
        shifts.push(sh);
      });
    }
  }
  const expenses = []; let eid = 0;
  for (let day = 30; day >= 0; day -= 3) P.spend.forEach(([cat, note, amt], i) => { if ((day + i) % 2) return;
    expenses.push({ id: 'ex' + (++eid), business_id: BIZ, branch_id: 'br-1', category: cat, category_id: 'ec-' + cat.toLowerCase(), amount: amt, description: note, note,
      payment_method: i % 2 ? 'mpesa' : 'cash', created_at: iso(at(day, 10 + i, 15)), cashier_name: i % 2 ? users[1].name : users[2].name, recorded_by: users[1].id }); });
  const customers = P.customers.map(([name, phone], i) => ({ id: 'cu' + (i + 1), business_id: BIZ, name, phone, email: null, loyalty_points: 120 * (i + 1), total_spent: 18500 - i * 2300,
    visit_count: 24 - i * 3, last_visit_at: iso(at(i, 13, 0)), created_at: created, credit_limit: i < 3 ? 50000 : 0, credit_balance: [12400, 5600, 1800, 0, 0][i] }));
  const suppliers = P.suppliers.map(([name, note], i) => ({ id: 'su' + (i + 1), business_id: BIZ, name, contact_name: null, phone: `0700 30${i} 00${i}`, email: null, notes: note, status: 'active', created_at: created }));

  const D = { biz, P, scenario, BIZ, now, at, iso, ymd, food, business, branches, roles, users, menus, categories, products, variantGroups, modifierGroups, tables, devices,
    orders, shifts, expenses, customers, suppliers, ext: {} };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const me = scenario.as || 'owner';   // owner (default) | manager | cashier
  const person = users.find((u) => u.id === (me === 'owner' ? 'u-owner' : me === 'manager' ? 'u-manager' : 'u-cashier'));
  D.me = person; D.isOwner = me === 'owner';
  D.token = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: person.id, businessId: BIZ, branchId: person.branch_id || 'br-1', isOwner: D.isOwner, role: person.role_name, parts: true, tokenType: 'access', exp: Math.floor(now / 1000) + 86400 * 365 })}.demo`;
  D.supabaseSession = () => ({ access_token: D.token(), refresh_token: 'demo-refresh', token_type: 'bearer', expires_in: 86400 * 365, expires_at: Math.floor(Date.now() / 1000) + 86400 * 365,
    user: { id: 'sb-' + person.id, aud: 'authenticated', role: 'authenticated', email: person.email || P.business.email, app_metadata: {}, user_metadata: { name: person.name }, created_at: created } });
  D.tokens = () => ({ swiftpos_access_token: D.token(), swiftpos_refresh_token: 'demo-refresh', swiftpos_active_branch: scenario.branch || 'all' });
  // The branch a call is about: the X-Branch-Id the page sends is not seen here, so `branch_id` in the query, else every branch.
  D.inBranch = (rows, q = {}) => (q.branch_id && q.branch_id !== 'all' ? rows.filter((r) => r.branch_id === q.branch_id) : rows);
  return D;
}
module.exports = { load };
