// Mock API + static server for dashboard screenshots. Serves dist-shots and answers /api/* with dummy data.
// node mock-server.cjs   (PORT 4000). No database, no network — pure dummy data.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', 'dist-shots');
const PORT = 4000;
const now = Date.now();
const iso = (minAgo) => new Date(now - minAgo * 60000).toISOString();
// Mama Lishe Grill brand logo as a data-URI (ThemeLayer reads its pixels for the logo chip).
let LOGO = null;
try { LOGO = 'data:image/png;base64,' + fs.readFileSync('C:/swiftpos/pos/apps/website/public/demo-brands/mama-lishe-grill-mark.png').toString('base64'); } catch (e) { /* no logo */ }

// ---- dummy data building blocks ----
const BIZ = { id: 'biz-1', name: 'Mama Lishe Grill', currency: 'KES', slug: 'mama-lishe-grill', type: 'restaurant', vat_rate: 16 };
const BRANCHES = [
  { id: 'br-1', name: 'Ngong Road', is_primary: true, desktop_licensed: true, timezone: 'Africa/Nairobi' },
  { id: 'br-2', name: 'Westlands', is_primary: false, desktop_licensed: true, timezone: 'Africa/Nairobi' },
];
const OWNER = { id: 'u-owner', email: 'achieng@mamalishe.co.ke', name: 'Achieng', full_name: 'Achieng Otieno', phone: '0717 675 635', role: 'owner' };
const CATS = [{ id: 'c1', name: 'Grill' }, { id: 'c2', name: 'Mains' }, { id: 'c3', name: 'Sides' }, { id: 'c4', name: 'Drinks' }];
const IMGMAP = { 'Nyama Choma 1kg': 'nyama-choma', 'Nyama Choma 500g': 'nyama-choma-500', 'Chicken Wings': 'chicken-wings', 'Quarter Chicken': 'quarter-chicken', 'Half Chicken': 'half-chicken', 'Mbuzi Ribs': 'mbuzi-ribs', 'Samosa (2)': 'samosa', 'Mishkaki': 'mishkaki', 'Tilapia Whole': 'tilapia', 'Pilau': 'pilau', 'Chicken Burger': 'chicken-burger', 'Beef Burger': 'beef-burger', 'Chips Masala': 'chips-masala', 'Kachumbari': 'kachumbari', 'Ugali': 'ugali', 'Chapati': 'chapati', 'Passion Juice': 'passion-fruit', 'Soda 500ml': 'soda', 'Masala Tea': 'masala-tea', 'Water 500ml': 'water' };
const DISH = (id, name, price, cat) => { const cn = (CATS.find((c) => c.id === cat) || {}).name; return { id, name, price, selling_price: price, base_price: price, category_id: cat, category_name: cn, categories: { name: cn }, status: 'active', image_url: IMGMAP[name] ? `/demo-products/${IMGMAP[name]}.webp` : null, has_variants: false, track_stock: false, vat_rate: 16 }; };
const DISHES = [DISH('p1', 'Nyama Choma 1kg', 1450, 'c1'), DISH('p2', 'Nyama Choma 500g', 800, 'c1'), DISH('p3', 'Chicken Wings', 650, 'c1'), DISH('p4', 'Quarter Chicken', 650, 'c1'), DISH('p5', 'Half Chicken', 1150, 'c1'), DISH('p6', 'Mbuzi Ribs', 950, 'c1'), DISH('p7', 'Samosa (2)', 120, 'c1'), DISH('p8', 'Mishkaki', 300, 'c1'), DISH('p9', 'Tilapia Whole', 1500, 'c2'), DISH('p10', 'Pilau', 550, 'c2'), DISH('p11', 'Chicken Burger', 650, 'c2'), DISH('p12', 'Beef Burger', 750, 'c2'), DISH('p13', 'Chips Masala', 300, 'c3'), DISH('p14', 'Kachumbari', 150, 'c3'), DISH('p15', 'Ugali', 100, 'c3'), DISH('p16', 'Chapati', 50, 'c3'), DISH('p17', 'Passion Juice', 250, 'c4'), DISH('p18', 'Soda 500ml', 100, 'c4'), DISH('p19', 'Masala Tea', 120, 'c4'), DISH('p20', 'Water 500ml', 80, 'c4')];
const SESSION = {
  user: OWNER, owner: OWNER, business: BIZ, branches: BRANCHES, role: 'owner', partner: false, isPartner: false,
  permissions: { '*': true }, mustChangePassword: false, must_change_password: false, name: OWNER.name, email: OWNER.email,
};

// Keyed handlers (exact path). Everything else falls to the heuristic default.
const H = {
  'GET /api/auth/session': () => SESSION,
  'GET /api/auth/me': () => SESSION,
  'GET /api/branches': () => BRANCHES,
  'GET /api/business': () => ({ ...BIZ, branches: BRANCHES, owner: OWNER, name: BIZ.name }),
  'GET /api/business/cloud-trial': () => ({ active: false, onTrial: false, daysLeft: null, plan: 'paid', paidUntil: iso(-60 * 24 * 120), status: 'active' }),
  'GET /api/notifications': () => ({ notifications: [], unread: 0, items: [], count: 0 }),
  'GET /api/changes/count': () => ({ count: 0 }),
  'GET /api/credit/sales/count': () => ({ count: 0 }),
  'GET /api/stock/requests/count': () => ({ count: 0 }),
  'GET /api/stock/ingredients': () => [],
  'GET /api/business/settings': () => [],
  'GET /api/orders': () => ({ total: 84, page: 1, pageSize: 20, orders: [
    { id: 'o1', order_number: 'NG-0142', created_at: iso(6), order_type: 'dine_in', status: 'completed', total: 1800, payments: [{ method: 'mpesa', amount: 1800 }], cashier_name: 'Wanjiru', branch_name: 'Ngong Road', item_count: 3 },
    { id: 'o2', order_number: 'NG-0141', created_at: iso(14), order_type: 'takeaway', status: 'completed', total: 650, payments: [{ method: 'cash', amount: 650 }], cashier_name: 'Wanjiru', branch_name: 'Ngong Road', item_count: 2 },
    { id: 'o3', order_number: 'NG-0140', created_at: iso(48), order_type: 'dine_in', status: 'completed', total: 2450, payments: [{ method: 'cash', amount: 1450 }, { method: 'mpesa', amount: 1000 }], cashier_name: 'Otieno', branch_name: 'Ngong Road', item_count: 5 },
    { id: 'o4', order_number: 'NG-0139', created_at: iso(95), order_type: 'delivery', status: 'completed', total: 1150, payments: [{ method: 'card', amount: 1150 }], cashier_name: 'Otieno', branch_name: 'Ngong Road', item_count: 4 },
    { id: 'o5', order_number: 'NG-0138', created_at: iso(130), order_type: 'takeaway', status: 'voided', total: 350, payments: [{ method: 'cash', amount: 350 }], cashier_name: 'Wanjiru', branch_name: 'Ngong Road', item_count: 1 },
    { id: 'o6', order_number: 'NG-0137', created_at: iso(165), order_type: 'dine_in', status: 'completed', total: 3250, payments: [{ method: 'mpesa', amount: 3250 }], cashier_name: 'Wanjiru', branch_name: 'Ngong Road', item_count: 7 },
    { id: 'o7', order_number: 'NG-0136', created_at: iso(190), order_type: 'dine_in', status: 'completed', total: 980, payments: [{ method: 'mpesa', amount: 980 }], cashier_name: 'Otieno', branch_name: 'Ngong Road', item_count: 2 },
    { id: 'o8', order_number: 'NG-0135', created_at: iso(225), order_type: 'takeaway', status: 'completed', total: 1450, payments: [{ method: 'cash', amount: 1450 }], cashier_name: 'Wanjiru', branch_name: 'Ngong Road', item_count: 3 },
  ] }),
  'GET /api/analytics/recommendations': () => ({
    summary: { good: 'Sales held steady this week — Nyama Choma and Chicken Wings carried the evenings.', worry: 'Cash came up KES 350 short on two shifts.', tone: 'up' },
    recommendations: [
      { id: 'r1', kind: 'menu', title: 'Push Tilapia Whole at lunch', why: 'It sells 3× more between 12–2pm than any other hour, but you run out by 1:30.', impact: 12000, impactPer: 'month', impactKind: 'gain', assumption: 'Prep 6 more portions for the lunch rush.', confidence: 'high', evidence: 'times' },
      { id: 'r2', kind: 'credit', title: 'Chase KES 19,800 in credit', why: 'Acme Offices and Riverside Apartments are 9 days overdue.', impact: 19800, impactPer: 'once', impactKind: 'collect', assumption: 'A reminder usually clears it within 3 days.', confidence: 'high', evidence: 'credit' },
      { id: 'r3', kind: 'together', title: 'Bundle Nyama Choma + Kachumbari', why: '68% of Nyama Choma orders already add Kachumbari — a combo lifts the average bill.', impact: 8400, impactPer: 'month', impactKind: 'gain', assumption: 'Offer them together at a small saving.', confidence: 'medium', evidence: 'together' },
    ],
    costsHidden: false,
    found: { monthly: 20400, once: 19800, count: 3, atRisk: 0, line: null },
    stockNote: null, hooks: {},
  }),
  'GET /api/analytics/overview': () => {
    const kpi = (value, tone, deltaPct) => { const previous = Math.round(value * (1 - deltaPct)); return { value, previous, delta: value - previous, deltaPct, tone }; };
    const days = [38400, 41200, 36800, 44100, 52300, 61800, 60050].map((revenue, i) => ({ day: iso((6 - i) * 1440).slice(0, 10), revenue, orders: Math.round(revenue / 715), avgBill: 715, atRisk: i === 3 ? 350 : 0, prevDay: iso((13 - i) * 1440).slice(0, 10), prevRevenue: Math.round(revenue * 0.95), prevOrders: Math.round(revenue * 0.95 / 715) }));
    return {
      period: { from: days[0].day, to: days[6].day }, previous: { from: iso(13 * 1440).slice(0, 10), to: iso(7 * 1440).slice(0, 10) },
      days,
      kpis: { revenue: kpi(60050, 'up', 0.08), orders: kpi(84, 'up', 0.05), avgBill: kpi(715, 'flat', 0), margin: kpi(0.64, 'up', 0.03), atRisk: kpi(350, 'down', -0.4) },
      atRiskParts: { voids: 350, refunds: 0, discounts: 0, wastage: 0 },
      paymentMix: [{ key: 'mpesa', label: 'M-Pesa', amount: 33500, share: 0.56 }, { key: 'cash', label: 'Cash', amount: 21650, share: 0.36 }, { key: 'card', label: 'Card', amount: 4900, share: 0.08 }],
      marginHidden: false, wastageHidden: false, noCost: null,
    };
  },
  'GET /api/analytics/item-times': () => ({ dayparts: [], items: [] }),
  'GET /api/analytics/together': () => ({ pairs: [] }),
  'GET /api/analytics/menu-engineering': () => ({ items: [], costsHidden: false }),
  'GET /api/tills-days/overview': () => ({ pointsOfSale: [
    { device_id: 'dev-1', label: 'Counter', terminal_code: 'NG-T1', day: { business_date: new Date(now).toISOString().slice(0, 10), status: 'open' }, openShifts: 1, drawers: 1, lastSeen: iso(2) },
    { device_id: 'dev-2', label: 'Bar', terminal_code: 'NG-T2', day: { business_date: new Date(now).toISOString().slice(0, 10), status: 'open' }, openShifts: 1, drawers: 1, lastSeen: iso(8) },
  ] }),
  'GET /api/business/branding': () => ({ themes_enabled: true, theme_id: 'teal', primary_hex: '#E4572E', secondary_hex: null, logo_png: LOGO }),
  'GET /api/products': () => DISHES,
  'GET /api/categories': () => CATS,
  'GET /api/recipes': () => [],
  'GET /api/offers': () => [
    { id: 'of1', name: 'Happy Hour -20%', type: 'percent', value: 20, scope: 'category', active: true, running: true, days: 'Every day', branches: 'Every branch', starts_at: iso(600), ends_at: null },
    { id: 'of2', name: 'Lunch Combo', type: 'combo', value: 650, scope: 'items', active: true, running: true, days: 'Mon–Fri', branches: 'Every branch', starts_at: iso(600), ends_at: null },
  ],
  'GET /api/discounts': () => [
    { id: 'd1', name: 'Staff meal', type: 'percent', value: 50, active: true },
    { id: 'd2', name: 'Manager comp', type: 'amount', value: 200, active: true },
  ],
  'GET /api/promotions': () => [],
  'GET /api/loyalty/customers': () => ({ customers: [
    { id: 'c1', name: 'Acme Offices', phone: '0722 000 111', visits: 38, spent: 142500, points: 1420, last_visit: iso(60 * 26), credit: 12400, tier: 'Gold' },
    { id: 'c2', name: 'Riverside Apartments', phone: '0733 222 333', visits: 21, spent: 88400, points: 884, last_visit: iso(60 * 50), credit: 5600, tier: 'Silver' },
    { id: 'c3', name: 'Grace Wambui', phone: '0711 445 667', visits: 14, spent: 32100, points: 321, last_visit: iso(60 * 8), credit: 0, tier: 'Silver' },
    { id: 'c4', name: 'Brian Otieno', phone: '0700 998 877', visits: 6, spent: 9800, points: 98, last_visit: iso(60 * 72), credit: 0, tier: 'Bronze' },
  ] }),
  'GET /api/expenses': () => [
    { id: 'ex1', category: 'Supplies', category_name: 'Supplies', amount: 3200, note: 'Charcoal & gas', created_at: iso(180), method: 'cash', recorded_by: 'Achieng' },
    { id: 'ex2', category: 'Transport', category_name: 'Transport', amount: 800, note: 'Market run', created_at: iso(300), method: 'cash', recorded_by: 'Wanjiru' },
    { id: 'ex3', category: 'Repairs', category_name: 'Repairs', amount: 4500, note: 'Fridge service', created_at: iso(600), method: 'mpesa', recorded_by: 'Achieng' },
  ],
  'GET /api/expenses/categories': () => [{ id: 'e1', name: 'Supplies' }, { id: 'e2', name: 'Transport' }, { id: 'e3', name: 'Repairs' }],
  'GET /api/staff': () => [
    { id: 'u-wanjiru', name: 'Wanjiru', role: 'cashier', pin_set: true, branch_name: 'Ngong Road', active: true },
    { id: 'u-otieno', name: 'Otieno', role: 'cashier', pin_set: true, branch_name: 'Ngong Road', active: true },
    { id: 'u-achieng', name: 'Achieng', role: 'manager', pin_set: true, branch_name: 'Ngong Road', active: true },
  ],
  'GET /api/staff/permissions': () => [],
  'GET /api/staff/roles': () => [{ id: 'cashier', name: 'Cashier' }, { id: 'manager', name: 'Manager' }],
  'GET /api/staff/permission-groups': () => [],
  'GET /api/staff/web-access': () => [],
  'GET /api/loss-alerts': () => [],
  'GET /api/changes': () => [],
  'GET /api/reservations/waitlist': () => [],
  'GET /api/kitchen/tickets': () => {
    const V = (g, o) => ({ variant_group_name: g, variant_option_name: o });
    const it = (quantity, product_name, { variants = [], mods = [], notes = null } = {}) => ({ quantity, product_name, order_item_variants: variants, order_item_modifiers: mods.map((m) => ({ modifier_option_name: m })), notes });
    return [
      { id: 't1', status: 'new', created_at: iso(2), orders: { order_number: 'NG-0142 · Table 4', order_type: 'dine in', notes: null, order_items: [
        it(1, 'Nyama Choma 1kg', { notes: 'Well done' }), it(2, 'Chips Masala', { variants: [V('Spice', 'Spicy')] }), it(1, 'Kachumbari') ] } },
      { id: 't2', status: 'preparing', created_at: iso(6), orders: { order_number: 'NG-0143 · Table 2', order_type: 'dine in', notes: 'Allergy: no peanuts', order_items: [
        it(1, 'Chicken Wings'), it(1, 'Tilapia Whole', { notes: 'No chilli' }), it(2, 'Ugali') ] } },
      { id: 't3', status: 'new', created_at: iso(1), orders: { order_number: 'NG-0144 · Takeaway', order_type: 'takeaway', notes: null, order_items: [
        it(2, 'Beef Burger', { variants: [V('Spice', 'Spicy')], mods: ['Extra cheese'] }), it(2, 'Chips Masala') ] } },
      { id: 't4', status: 'ready', created_at: iso(12), orders: { order_number: 'NG-0145 · Table 6', order_type: 'dine in', notes: null, order_items: [
        it(1, 'Half Chicken'), it(1, 'Pilau') ] } },
    ];
  },
  'GET /api/flags': () => ({}),
  'GET /api/reports/sales': () => ({
    summary: { totalRevenue: 60050, totalOrders: 84, avgOrderValue: 714.88, totalVat: 8282.76, mpesa: 33500, cash: 21650, card: 4900 },
    mpesa: 33500,
    paymentMethods: { mpesa: 33500, cash: 21650, card: 4900 },
    dailySeries: [48200, 52300, 61800, 58200, 55400, 63200, 60050].map((revenue, i) => ({ date: iso((6 - i) * 1440).slice(0, 10), revenue, orders: Math.round(revenue / 715) })),
    hourly: [8, 9, 10, 11, 12, 13, 14, 15].map((h, i) => ({ hour: h, revenue: [1200, 3400, 4100, 6900, 12800, 14600, 9800, 7250][i], orders: [2, 5, 6, 9, 17, 20, 14, 11][i] })),
  }),
  'GET /api/reports/products': () => ({ products: [
    { name: 'Nyama Choma 1kg', quantity: 11, qty: 11, revenue: 15950 },
    { name: 'Chicken Wings', quantity: 14, qty: 14, revenue: 9100 },
    { name: 'Chips Masala', quantity: 24, qty: 24, revenue: 7200 },
    { name: 'Tilapia Whole', quantity: 4, qty: 4, revenue: 6000 },
    { name: 'Passion Juice', quantity: 22, qty: 22, revenue: 5500 },
  ] }),
  'GET /api/shifts': () => [
    { id: 'sh-1', cashier_name: 'Wanjiru', cashier: 'Wanjiru', staff_name: 'Wanjiru', branch_name: 'Ngong Road', till: 'Counter', device_label: 'Counter', opened_at: iso(14 * 60 + 42), opening_float: 2000, orders: 53, sales: 38400, status: 'open' },
    { id: 'sh-2', cashier_name: 'Otieno', cashier: 'Otieno', staff_name: 'Otieno', branch_name: 'Ngong Road', till: 'Bar', device_label: 'Bar', opened_at: iso(6 * 60 + 40), opening_float: 1000, orders: 31, sales: 21650, status: 'open' },
  ],
  'GET /api/inventory': () => [
    { product_id: 'p-oil', products: { name: 'Cooking oil (20L)' }, quantity: 2, low_stock_threshold: 5, unit: 'jerrican' },
    { product_id: 'p-soda', products: { name: 'Soda 500ml' }, quantity: 8, low_stock_threshold: 24, unit: 'crate' },
    { product_id: 'p-rice', products: { name: 'Pilau rice (10kg)' }, quantity: 1, low_stock_threshold: 4, unit: 'bag' },
  ],
};

const seen = new Set();
function apiResponse(method, pathname) {
  const key = `${method} ${pathname}`;
  if (H[key]) return H[key]();
  // heuristic default: lists for plural-ish, object otherwise
  seen.add(key);
  if (/list|orders|branches|products|customers|shifts|reports|methods|sessions|items|rows|history|offers|promotions|discounts|expenses|categories|menus|combos|terminals|approvals|reservations/i.test(pathname)) return [];
  return {};
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.map': 'application/json' };

http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const p = u.pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (p.startsWith('/api/')) {
    const body = apiResponse(req.method, p);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(body));
  }
  // product/brand images from the website's public folder
  if (p.startsWith('/demo-products/') || p.startsWith('/demo-brands/')) {
    const dp = path.join('C:/swiftpos/pos/apps/website/public', p);
    return fs.readFile(dp, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/webp', 'Access-Control-Allow-Origin': '*' }); res.end(data); });
  }
  // static (SPA): serve the file, else index.html
  let file = path.join(ROOT, p);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`mock serving dist-shots + /api on :${PORT}`));

// dump unhandled API paths on demand
process.on('SIGUSR2', () => console.log('UNHANDLED:', JSON.stringify([...seen])));
setInterval(() => { if (seen.size) { console.log('UNHANDLED so far:', JSON.stringify([...seen])); } }, 4000);
