// The catalogue: Menu › Menus (Departments at a shop), Categories, Products (with their choices and extras, per-branch
// availability, barcodes, bulk price and the spreadsheet upload), Print labels, Discounts, Offers and Combo Meals.
// Written from the real routes (apps/server/src/routes/menus.ts, categories.ts, products.ts, variants.ts, modifiers.ts,
// discounts.ts, offers.ts, combos.ts; GET /api/recipes from recipes.ts), so every answer has the shape the screens read.
// The catalogue's own demo data (discounts, offers, combo items, who is off which branch's menu, label settings) is kept
// in D.ext.catalogue, built here from D by D.biz; writes change D, so a screen shows what was saved.
const { status, byId, r2 } = require('./util.cjs');

const COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
const DEFAULT_LABELS = { widthMm: 50, heightMm: 30, gapMm: 2, showName: true, showPrice: true, showBarcode: true, showDigits: true, showBusiness: false,
  unitText: '', dpi: 203, sheet: { preset: '3x8', paper: 'A4', cols: 3, rows: 8, labelWidthMm: 63.5, labelHeightMm: 33.9, marginTopMm: 12.9, marginLeftMm: 7.2, gapXMm: 2.5, gapYMm: 0 } };
const DEFAULT_NUMBERING = { format: 'EAN13', prefix: '20', start: 1, length: 13, checkDigit: true };
const ean13 = (twelve) => { const s = [...twelve].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0); return twelve + ((10 - (s % 10)) % 10); };
// The demo's photos (/demo-products/<name>.webp) live in the website's public folder, which the web app on :5190 does not
// serve: a product's photo goes out as a data: URL of that file, so every screen that shows it has it.
const PHOTOS = require('path').join(__dirname, '..', '..', '..', 'public');
const photo = (u) => { if (typeof u !== 'string' || !u.startsWith('/demo-products/')) return u;
  try { return 'data:image/webp;base64,' + require('fs').readFileSync(require('path').join(PHOTOS, u)).toString('base64'); } catch { return u; } };
const key = (s) => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

module.exports = (r, D) => {
  const food = D.food; const nowIso = () => D.iso(new Date(D.now));
  let seq = 0; const newId = (p) => `${p}-new-${++seq}`;
  const day = (n) => D.ymd(new Date(D.now.getTime() + n * 86400000));

  // ── The data ────────────────────────────────────────────────────────────────────────────────────────────────────────
  // Menus carry their columns (migrations 155, 165); a shop's departments get icons; categories a colour.
  const icons = food ? { m1: '🍖', m2: '🍳' } : { m1: '🛒', m2: '🥤', m3: '🧽', m4: '🧴' };
  D.menus.forEach((m) => Object.assign(m, { color: null, icon: icons[m.id] || null, availability: null, deleted_at: null, updated_at: m.created_at }));
  D.categories.forEach((c, i) => { if (!c.color) c.color = COLORS[i % COLORS.length]; });
  D.products.forEach((p) => { p.image_url = photo(p.image_url); });
  // A shop's Household department holds its cleaning shelf (the Soap category stays under Personal care).
  const C = D.ext.catalogue = {
    hidden: food ? { p6: ['br-2'], p9: ['br-2'] } : { sp6: ['br-2'] },   // off that branch's menu (product_branches_hidden)
    labels: null, numbering: null,
    comboItems: {},   // combo id → [{ id, product_id, quantity, sort_order }]
    deliveries: food ? [] : [{ at: day(-2), items: [['sp2', 24], ['sp9', 12], ['sp11', 10], ['sp4', 30], ['sp13', 24]] }],
    discounts: [], offers: [],
  };
  const created = (n) => D.iso(new Date(D.now.getTime() - n * 86400000));
  const disc = (id, name, type, value, o = {}) => ({ id, business_id: D.BIZ, name, type, value, applies_to: 'order', promo_code: null, min_order_value: 0,
    max_uses: null, used_count: 0, expires_at: null, status: 'active', created_at: created(o.age ?? 60), ...o });
  C.discounts = food ? [
    disc('d1', 'Staff meal', 'percentage', 50, { used_count: 46, age: 120 }),
    disc('d2', 'Regular customer', 'percentage', 10, { used_count: 128, age: 100 }),
    disc('d3', 'Birthday treat', 'fixed', 500, { promo_code: 'BDAY500', min_order_value: 2000, max_uses: 100, used_count: 23, expires_at: day(25) + 'T00:00:00.000Z', age: 40 }),
    disc('d4', 'Acme Offices lunch', 'percentage', 15, { promo_code: 'ACME15', max_uses: 200, used_count: 31, age: 30 }),
    disc('d5', 'Mashujaa Day', 'percentage', 12, { promo_code: 'MASHUJAA', used_count: 64, expires_at: day(-46) + 'T00:00:00.000Z', status: 'inactive', age: 55 }),
  ] : [
    disc('d1', 'Staff discount', 'percentage', 5, { used_count: 88, age: 120 }),
    disc('d2', 'Bulk buyer', 'fixed', 200, { min_order_value: 5000, used_count: 37, age: 90 }),
    disc('d3', 'Loyal customer', 'percentage', 3, { promo_code: 'KIJANI3', used_count: 142, age: 70 }),
    disc('d4', 'St. Mary’s School kitchen', 'percentage', 7, { promo_code: 'STMARYS7', max_uses: 100, used_count: 18, age: 30 }),
    disc('d5', 'Mashujaa Day', 'percentage', 10, { promo_code: 'MASHUJAA', used_count: 51, expires_at: day(-46) + 'T00:00:00.000Z', status: 'inactive', age: 55 }),
  ];
  const offer = (id, o) => ({ id, name: '', kind: 'percent_off', value: 0, spend_type: 'amount', applies_to: 'all', product_ids: [], category_ids: [], buy_qty: 0, get_qty: 0,
    get_product_id: null, min_spend: 0, meal_items: [], start_date: null, end_date: null, days: null, start_time: null, end_time: null, branch_ids: null, active: true,
    created_by_name: D.P.owner, created_at: created(o.age ?? 20), updated_at: created(o.age ?? 20), deleted_at: null, ...o });
  C.offers = food ? [
    offer('of1', { name: 'Happy hour drinks', kind: 'percent_off', value: 20, applies_to: 'categories', category_ids: ['c4'], start_time: '17:00', end_time: '19:00', age: 30 }),
    offer('of2', { name: 'Wings Wednesday', kind: 'special_price', value: 550, applies_to: 'products', product_ids: ['p3'], days: [3], age: 25 }),
    offer('of3', { name: 'Chapati 2 + 1 free', kind: 'buy_get', buy_qty: 2, get_qty: 1, applies_to: 'products', product_ids: ['p16'], age: 18 }),
    offer('of4', { name: 'Weekend spend 3,000', kind: 'spend_get', value: 10, spend_type: 'percent', min_spend: 3000, days: [0, 6], age: 12 }),
    offer('of5', { name: 'Choma meal deal', kind: 'meal', value: 1000, age: 8, branch_ids: ['br-2'],
      meal_items: [{ label: 'Choma', product_ids: ['p2'], category_ids: [], qty: 1 }, { label: 'Side', product_ids: [], category_ids: ['c3'], qty: 1 }, { label: 'Drink', product_ids: [], category_ids: ['c4'], qty: 1 }] }),
  ] : [
    offer('of1', { name: 'Weekend milk', kind: 'special_price', value: 110, applies_to: 'products', product_ids: ['sp2'], days: [0, 6], age: 30 }),
    offer('of2', { name: 'Soda 3 + 1 free', kind: 'buy_get', buy_qty: 3, get_qty: 1, applies_to: 'products', product_ids: ['sp13'], age: 22 }),
    offer('of3', { name: 'Spend 5,000 save 250', kind: 'spend_get', value: 250, spend_type: 'amount', min_spend: 5000, age: 15 }),
    offer('of4', { name: 'Fresh produce 10% off', kind: 'percent_off', value: 10, applies_to: 'categories', category_ids: ['c4'], branch_ids: ['br-2'], start_time: '18:00', end_time: '21:00', age: 9 }),
    offer('of5', { name: 'Chai pack', kind: 'meal', value: 260, age: 5,
      meal_items: [{ label: 'Milk', product_ids: ['sp2'], category_ids: [], qty: 1 }, { label: 'Sugar', product_ids: ['sp11'], category_ids: [], qty: 1 }] }),
  ];
  // Combo meals (a restaurant's set meals): products with is_combo, their items in combo_items.
  const addCombo = (id, name, description, price, items, cat = 'c2') => {
    D.products.push({ ...D.products.find((p) => p.category_id === cat), id, name, description, base_price: price, combo_price: price, is_combo: true,
      image_url: id === 'cb3' ? null : byId(D.products, items[0][0]).image_url,   // the bucket has no photo yet (the photo lesson adds one)
      has_variants: false, has_modifiers: false, track_stock: false, barcode: null, plu_code: null, cost_price: null, reorder_level: null, category_id: cat,
      categories: { name: D.categories.find((c) => c.id === cat).name }, sort_order: D.products.length + 1 });
    C.comboItems[id] = items.map(([product_id, quantity], i) => ({ id: `${id}-ci${i}`, product_id, quantity, sort_order: i }));
  };
  if (food) {
    addCombo('cb1', 'Choma Combo', 'Nyama Choma 500g with ugali, kachumbari and a soda', 1000, [['p2', 1], ['p15', 1], ['p14', 1], ['p18', 1]]);
    addCombo('cb2', 'Burger Meal', 'Chicken burger, chips masala and a soda', 950, [['p11', 1], ['p13', 1], ['p18', 1]]);
    addCombo('cb3', 'Family Wings Bucket', 'Two plates of wings, two chips and four sodas', 2100, [['p3', 2], ['p13', 2], ['p18', 4]]);
  } else {
    // Two items from a local baker, with no maker's barcode yet (the Generate barcodes lesson gives them one).
    const local = (id, name, price, cost, img) => D.products.push({ ...byId(D.products, 'sp4'), id, name, description: 'From the local baker', base_price: price, cost_price: cost,
      image_url: img ? photo(`/demo-products/${img}.webp`) : null, barcode: null, plu_code: null, track_stock: false, reorder_level: null, sort_order: D.products.length + 1 });
    local('sp18', 'Samosa (each)', 30, 18, 'samosa'); local('sp19', 'Chapati (each)', 25, 14, null);   // no photo yet (the photo lesson adds one)
  }

  // ── Menus (routes/menus.ts) ─────────────────────────────────────────────────────────────────────────────────────────
  const liveMenus = () => D.menus.filter((m) => !m.deleted_at).sort((a, b) => a.sort_order - b.sort_order);
  const withCount = (m) => ({ ...m, category_count: D.categories.filter((c) => c.menu_id === m.id).length });
  r('GET', '/api/menus', () => liveMenus().map(withCount));
  r('POST', '/api/menus', ({ body }) => {
    const name = String(body.name ?? '').trim();
    if (!name) return status(400, { error: 'A menu needs a name' });
    if (liveMenus().some((m) => key(m.name) === key(name))) return status(409, { error: `A menu called "${name}" already exists` });
    const m = { id: newId('m'), business_id: D.BIZ, name, color: body.color ?? null, icon: body.icon ?? null, sort_order: Math.max(0, ...liveMenus().map((x) => x.sort_order)) + 1,
      active: true, status: 'active', availability: body.availability ?? null, deleted_at: null, created_at: nowIso(), updated_at: nowIso() };
    D.menus.push(m); return { ...m, category_count: 0 };
  });
  r('POST', '/api/menus/reorder', ({ body }) => {
    const ids = (body.ids || []).filter((id) => liveMenus().some((m) => m.id === id)); let moved = 0;
    ids.forEach((id, i) => { const m = byId(D.menus, id); if (m.sort_order !== i + 1) { m.sort_order = i + 1; moved++; } });
    return { ok: true, moved };
  });
  r('PATCH', '/api/menus/:id', ({ params, body }) => {
    const m = liveMenus().find((x) => x.id === params.id); if (!m) return status(404, { error: 'Menu not found' });
    for (const k of ['name', 'color', 'icon', 'sort_order', 'active', 'availability']) if (body[k] !== undefined) m[k] = k === 'name' ? String(body[k]).trim() : body[k];
    m.updated_at = nowIso(); return { ...m };
  });
  r('DELETE', '/api/menus/:id', ({ params }) => {
    const m = liveMenus().find((x) => x.id === params.id); if (!m) return status(404, { error: 'Menu not found' });
    D.categories.forEach((c) => { if (c.menu_id === m.id) c.menu_id = null; });
    m.deleted_at = nowIso(); m.active = false; return status(204, null);
  });

  // ── Categories (routes/categories.ts) ───────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/categories', () => D.categories.slice().sort((a, b) => a.sort_order - b.sort_order));
  r('POST', '/api/categories', ({ body }) => {
    if (!body.name) return status(400, { error: 'name is required' });
    const c = { id: newId('c'), business_id: D.BIZ, name: body.name, color: body.color ?? null, icon: body.icon ?? null, sort_order: body.sort_order ?? 0, status: 'active',
      super_category: body.super_category ?? null, is_kitchen: body.is_kitchen === true, menu_id: body.menu_id ?? null, created_at: nowIso(), updated_at: nowIso() };
    D.categories.push(c); return c;
  });
  r('PATCH', '/api/categories/:id', ({ params, body }) => {
    const c = byId(D.categories, params.id); if (!c) return status(404, { error: 'Category not found' });
    for (const k of ['name', 'color', 'icon', 'status', 'super_category', 'is_kitchen', 'menu_id']) if (body[k] !== undefined) c[k] = body[k];
    if (body.name !== undefined) D.products.forEach((p) => { if (p.category_id === c.id) p.categories = { ...(p.categories || {}), name: c.name }; });
    c.updated_at = nowIso(); return { ...c };
  });
  r('DELETE', '/api/categories/:id', ({ params }) => {
    D.categories.splice(D.categories.findIndex((c) => c.id === params.id) >>> 0, 1);
    D.products.forEach((p) => { if (p.category_id === params.id) { p.category_id = null; p.categories = null; } });
    return status(204, null);
  });

  // ── Products (routes/products.ts) ───────────────────────────────────────────────────────────────────────────────────
  // GET: `*, categories(name, color, icon)`, by name. The columns the demo's rows leave out are filled as the table has them.
  const row = (p) => {
    const c = D.categories.find((x) => x.id === p.category_id);
    return { pieces_per_unit: 1, source: 'purchased', kra_item_class_code: null, show_days: null, platform_prices: null, fuel_unit: null, combo_price: null, is_combo: false, ...p,
      sold_by: p.sold_by === 'unit' ? 'each' : p.sold_by, unit_label: p.unit_label || (p.sold_by === 'weight' ? 'kg' : 'pc'),
      categories: c ? { name: c.name, color: c.color, icon: c.icon } : null,
      // CombosPage reads `price` (the real cloud sends only base_price — reported as a bug); the alias lets its picker show prices.
      price: p.base_price };
  };
  D.productRow = row;
  r('GET', '/api/products', ({ q }) => {
    let ps = D.products.slice();
    if (q.category_id) ps = ps.filter((p) => p.category_id === q.category_id);
    if (q.is_fuel !== undefined) ps = ps.filter((p) => !!p.is_fuel === (q.is_fuel === 'true'));
    if (q.status) ps = ps.filter((p) => p.status === q.status);
    return ps.sort((a, b) => a.name.localeCompare(b.name)).map(row);
  });
  r('GET', '/api/products/plu/:code', ({ params }) => { const p = D.products.find((x) => x.plu_code === params.code && x.status === 'active'); return p ? row(p) : status(404, { error: 'Product not found' }); });
  r('GET', '/api/products/barcode/:code', ({ params }) => { const p = D.products.find((x) => x.barcode === params.code && x.status === 'active'); return p ? row(p) : status(404, { error: 'Product not found' }); });

  const fields = ['name', 'description', 'base_price', 'category_id', 'image_url', 'track_stock', 'has_variants', 'has_modifiers', 'status', 'barcode', 'plu_code', 'sold_by',
    'is_fuel', 'fuel_unit', 'cost_price', 'reorder_level', 'pieces_per_unit', 'unit_label', 'source', 'tax_type', 'kra_item_class_code', 'is_kitchen', 'show_days'];
  const clash = (code, id) => code && D.products.find((p) => p.id !== id && String(p.barcode ?? '').trim() === String(code).trim());
  r('POST', '/api/products', ({ body }) => {
    if (!String(body.name ?? '').trim()) return status(400, { error: 'name is required' });
    if (Number(body.base_price) < 0) return status(400, { error: 'Price cannot be negative' });
    if (clash(body.barcode)) return status(409, { error: `Barcode ${body.barcode} is already assigned to another product` });
    const p = { id: newId('p'), business_id: D.BIZ, name: body.name.trim(), description: body.description?.trim() || null, base_price: parseFloat(body.base_price) || 0,
      cost_price: body.cost_price ? parseFloat(body.cost_price) : null, category_id: body.category_id ?? null, image_url: body.image_url ?? null, track_stock: body.track_stock ?? true,
      has_variants: false, has_modifiers: false, barcode: body.barcode?.trim() || null, plu_code: body.plu_code?.trim() || null, sold_by: body.sold_by ?? 'each',
      unit_label: body.unit_label ?? 'pc', is_fuel: false, reorder_level: body.reorder_level ?? null, tax_type: body.tax_type ?? 'B', kra_item_class_code: body.kra_item_class_code ?? null,
      show_days: body.show_days ?? null, status: 'active', is_combo: false, is_kitchen: null, created_at: nowIso(), updated_at: nowIso(), sort_order: D.products.length + 1 };
    D.products.push(p); return row(p);
  });
  r('PATCH', '/api/products/:id', ({ params, body }) => {
    const p = byId(D.products, params.id); if (!p) return status(404, { error: 'Product not found' });
    if (clash(body.barcode, p.id)) return status(409, { error: `Barcode ${body.barcode} is already assigned to another product` });
    for (const k of fields) if (body[k] !== undefined) p[k] = ['base_price', 'cost_price'].includes(k) && body[k] !== null ? parseFloat(body[k]) : body[k];
    if (typeof p.name === 'string') p.name = p.name.trim();
    p.updated_at = nowIso(); return row(p);
  });
  r('DELETE', '/api/products/:id', ({ params }) => { const p = byId(D.products, params.id); if (p) p.status = 'inactive'; return status(204, null); });
  r('PUT', '/api/products/:id/platform-prices', ({ params, body }) => {
    const p = byId(D.products, params.id); if (!p) return status(404, { error: 'Product not found' });
    const prices = Object.fromEntries(Object.entries(body.prices || {}).filter(([, v]) => v !== null && v !== '').map(([k, v]) => [k, Number(v)]));
    p.platform_prices = Object.keys(prices).length ? prices : null; return { id: p.id, prices };
  });
  // A625: which products are off which branch's menu.
  r('GET', '/api/products/branch-availability', () => ({ branches: D.branches.filter((b) => b.status === 'active').map((b) => ({ id: b.id, name: b.name, is_main: !!b.is_main }))
    .sort((a, b) => a.name.localeCompare(b.name)), hidden: JSON.parse(JSON.stringify(C.hidden)) }));
  r('PUT', '/api/products/:id/branches', ({ params, body }) => {
    if (!byId(D.products, params.id)) return status(404, { error: 'Product not found' });
    const want = [...new Set((body.hidden || []).map(String).filter((b) => D.branches.some((x) => x.id === b)))];
    if (want.length) C.hidden[params.id] = want; else delete C.hidden[params.id];
    return { ok: true, product_id: params.id, hidden: want };
  });
  // Many at once: stock tracking, costs, prices (A166 priceOps), the spreadsheet upload.
  r('PATCH', '/api/products/bulk-track/by-ids', ({ body }) => {
    const ps = D.products.filter((p) => (body.ids || []).includes(p.id)); ps.forEach((p) => { p.track_stock = body.track_stock === true; }); return { updated: ps.length };
  });
  r('PATCH', '/api/products/bulk-cost/by-ids', ({ body }) => {
    let updated = 0; (body.items || []).forEach((it) => { const p = byId(D.products, it.id); if (p) { p.cost_price = it.cost_price; updated++; } });
    return { updated, skipped: 0, errors: [] };
  });
  const applyOp = (cur, op) => {
    let next; const v = Number(op.value);
    if (op.type === 'set') next = v; else if (op.type === 'plus') next = cur + v;
    else if (op.type === 'percent') { if (v < -100) return { error: 'a discount cannot exceed 100%' }; next = cur * (1 + v / 100); }
    else if (op.type === 'round') { if (!(v > 0)) return { error: 'round step must be greater than 0' }; next = Math.round(cur / v) * v; }
    else return { error: `unknown operation: ${op.type}` };
    next = r2(next); return next < 0 ? { error: 'result would be a negative price' } : { next };
  };
  r('POST', '/api/products/bulk-price', ({ body }) => {
    const op = body.op || {};
    if (!['set', 'plus', 'percent', 'round'].includes(op.type)) return status(400, { error: 'op.type must be set, plus, percent or round' });
    if (!Number.isFinite(Number(op.value))) return status(400, { error: 'op.value must be a number' });
    const hasIds = Array.isArray(body.ids) && body.ids.length;
    if (!hasIds && body.category_id === undefined) return status(400, { error: 'select products by ids or a category_id' });
    const targets = D.products.filter((p) => (hasIds ? body.ids.includes(p.id) : p.category_id === body.category_id));
    const preview = targets.map((p) => ({ id: p.id, name: p.name, current: Number(p.base_price), ...applyOp(Number(p.base_price), op) }));
    if (body.dry_run) return { preview, would_update: preview.filter((x) => x.next !== undefined && x.next !== x.current).length, errors: preview.filter((x) => x.error).length };
    let updated = 0; const errors = [];
    preview.forEach((x) => { if (x.error) { errors.push({ id: x.id, error: x.error }); return; } if (x.next === x.current) return; byId(D.products, x.id).base_price = x.next; updated++; });
    return { updated, errors, preview };
  });
  r('POST', '/api/products/bulk', ({ body }) => {
    const rows = body.rows; if (!Array.isArray(rows) || !rows.length) return status(400, { error: 'rows array is required' });
    const out = { created: 0, updated: 0, errors: [], created_names: [], menus_created: [], categories_moved: 0, menu_errors: [] };
    rows.forEach((rw, i) => {
      const name = String(rw.name ?? '').trim(); if (!name) { out.errors.push({ row: i + 1, error: 'name is required' }); return; }
      const catName = String(rw.category_name ?? rw.category ?? '').trim();
      let cat = catName ? D.categories.find((c) => key(c.name) === key(catName)) : null;
      if (catName && !cat) { cat = { id: newId('c'), business_id: D.BIZ, name: catName, color: COLORS[D.categories.length % COLORS.length], icon: null, sort_order: D.categories.length + 1,
        status: 'active', super_category: null, is_kitchen: food, menu_id: null, created_at: nowIso(), updated_at: nowIso() }; D.categories.push(cat); }
      const menuName = String(rw.menu ?? '').trim();
      if (cat && menuName) {
        let m = liveMenus().find((x) => key(x.name) === key(menuName));
        if (!m) { m = { id: newId('m'), business_id: D.BIZ, name: menuName, color: null, icon: null, sort_order: liveMenus().length + 1, active: true, status: 'active', availability: null,
          deleted_at: null, created_at: nowIso(), updated_at: nowIso() }; D.menus.push(m); out.menus_created.push(menuName); }
        if (cat.menu_id !== m.id) { cat.menu_id = m.id; out.categories_moved++; }
      }
      const price = rw.price ?? rw.base_price; const cost = rw.cost_price;
      const patch = { ...(price !== undefined && price !== '' ? { base_price: Number(price) } : {}), ...(cost !== undefined && cost !== '' ? { cost_price: Number(cost) } : {}),
        ...(rw.description ? { description: String(rw.description) } : {}), ...(cat ? { category_id: cat.id } : {}), ...(rw.barcode ? { barcode: String(rw.barcode) } : {}) };
      const ex = D.products.find((p) => key(p.name) === key(name) && !p.is_combo);
      if (ex) { Object.assign(ex, patch, { updated_at: nowIso() }); out.updated++; return; }
      D.products.push({ id: newId('p'), business_id: D.BIZ, name, description: null, base_price: 0, cost_price: null, category_id: null, image_url: null, track_stock: !food,
        has_variants: false, has_modifiers: false, barcode: null, plu_code: null, sold_by: 'each', unit_label: 'pc', is_fuel: false, reorder_level: null, tax_type: 'B', status: 'active',
        is_combo: false, is_kitchen: null, created_at: nowIso(), updated_at: nowIso(), sort_order: D.products.length + 1, ...patch });
      out.created++; out.created_names.push(name);
    });
    return { ...out, summary: { total: rows.length, created: out.created, updated: out.updated, failed: out.errors.length } };
  });

  // Barcodes (A571/A574) and labels: in-store EAN-13s "20" + a 10-digit number + the check digit.
  const numbering = () => C.numbering || DEFAULT_NUMBERING;
  const nextCodes = (count) => {
    const s = numbering(); const taken = new Set(D.products.map((p) => String(p.barcode ?? '').trim()).filter(Boolean));
    const digits = s.length - s.prefix.length - 1; let top = Math.max(0, s.start - 1);
    taken.forEach((c) => { if (c.length === s.length && c.startsWith(s.prefix)) top = Math.max(top, Number(c.slice(s.prefix.length, -1))); });
    const out = []; let n = top; while (out.length < count) { n++; const code = ean13(s.prefix + String(n).padStart(digits, '0')); if (!taken.has(code)) out.push(code); }
    return { codes: out, remaining: 10 ** digits - 1 - top };
  };
  r('POST', '/api/products/barcodes/generate', ({ body }) => {
    const wanted = Array.isArray(body.product_ids) ? new Set(body.product_ids.map(String)) : null;
    const chosen = D.products.filter((p) => (wanted ? wanted.has(p.id) : p.status === 'active'));
    const targets = chosen.filter((p) => !String(p.barcode ?? '').trim());
    const plan = nextCodes(targets.length);
    if (body.dry_run === true) return { count: targets.length, already: chosen.length - targets.length, sample: plan.codes.slice(0, 3), remaining: plan.remaining, numbering: numbering() };
    const assigned = targets.map((p, i) => { p.barcode = plan.codes[i]; return { id: p.id, name: p.name, barcode: p.barcode }; });
    return { assigned, kept: [], count: assigned.length };
  });
  r('GET', '/api/products/barcodes/settings', () => numbering());
  r('PUT', '/api/products/barcodes/settings', ({ body }) => (C.numbering = { ...DEFAULT_NUMBERING, ...body }));
  r('GET', '/api/products/labels/settings', () => C.labels || DEFAULT_LABELS);
  r('PUT', '/api/products/labels/settings', ({ body }) => (C.labels = { ...DEFAULT_LABELS, ...body, sheet: { ...DEFAULT_LABELS.sheet, ...(body.sheet || {}) } }));
  r('GET', '/api/products/labels/restocked', ({ q }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(q.since ?? ''))) return status(400, { error: 'since must be a date (YYYY-MM-DD)' });
    const qty = {}; C.deliveries.filter((d) => d.at >= q.since).forEach((d) => d.items.forEach(([id, n]) => { qty[id] = (qty[id] || 0) + n; }));
    return Object.entries(qty).map(([product_id, quantity]) => ({ product_id, quantity }));
  });

  // ── Choices and extras (routes/variants.ts, modifiers.ts): `*, variant_options(*)` / `*, modifier_options(*)` ────────
  const vg = (g) => ({ ...g, variant_options: g.variant_options.map((o) => ({ variant_group_id: g.id, stock_factor: 1, linked_product_id: null, linked_ingredient_id: null, deduct_qty: 1, ...o }))
    .sort((a, b) => a.sort_order - b.sort_order) });
  const mg = (g) => ({ sort_order: 0, ...g, modifier_options: g.modifier_options.map((o) => ({ modifier_group_id: g.id, ...o })).sort((a, b) => a.sort_order - b.sort_order) });
  const needProduct = (q) => (!q.product_id ? status(400, { error: 'product_id required' }) : !byId(D.products, q.product_id) ? status(404, { error: 'Product not found' }) : null);
  r('GET', '/api/variants/groups', ({ q }) => needProduct(q) || D.variantGroups.filter((g) => g.product_id === q.product_id).map(vg));
  r('GET', '/api/modifiers/groups', ({ q }) => needProduct(q) || D.modifierGroups.filter((g) => g.product_id === q.product_id).map(mg));
  const stockOf = (o) => ({ stock_factor: Number(o.stock_factor) || 1, linked_product_id: o.linked_product_id || null, linked_ingredient_id: o.linked_ingredient_id || null, deduct_qty: Number(o.deduct_qty) || 1 });
  r('POST', '/api/variants/groups', ({ body }) => {
    const p = byId(D.products, body.product_id); if (!p || !body.name) return status(400, { error: 'product_id and name required' });
    const id = newId('vg'); const g = { id, product_id: p.id, business_id: D.BIZ, name: body.name, required: !!body.required, sort_order: 0,
      variant_options: (body.options || []).map((o, i) => ({ id: `${id}-o${i}`, name: o.name, price_adjustment: Number(o.price_adjustment) || 0, sort_order: i, ...stockOf(o) })) };
    D.variantGroups.push(g); p.has_variants = true; return vg(g);
  });
  r('DELETE', '/api/variants/groups/:id', ({ params }) => {
    const i = D.variantGroups.findIndex((g) => g.id === params.id); if (i < 0) return status(404, { error: 'Variant group not found' });
    const [g] = D.variantGroups.splice(i, 1); const p = byId(D.products, g.product_id); if (p && !D.variantGroups.some((x) => x.product_id === p.id)) p.has_variants = false;
    return status(204, null);
  });
  const findOpt = (groups, list, id) => { for (const g of groups) { const o = g[list].find((x) => x.id === id); if (o) return { g, o }; } return null; };
  r('POST', '/api/variants/options', ({ body }) => {
    const g = byId(D.variantGroups, body.variant_group_id); if (!g) return status(404, { error: 'Variant group not found' });
    const o = { id: newId('vo'), name: body.name, price_adjustment: Number(body.price_adjustment) || 0, sort_order: g.variant_options.length, ...stockOf(body) };
    g.variant_options.push(o); return { variant_group_id: g.id, ...o };
  });
  r('PATCH', '/api/variants/options/:id', ({ params, body }) => {
    const f = findOpt(D.variantGroups, 'variant_options', params.id); if (!f) return status(404, { error: 'Variant option not found' });
    if (body.name !== undefined) f.o.name = body.name; if (body.price_adjustment !== undefined) f.o.price_adjustment = Number(body.price_adjustment);
    if (['stock_factor', 'linked_product_id', 'linked_ingredient_id', 'deduct_qty'].some((k) => k in body)) Object.assign(f.o, stockOf(body));
    return { variant_group_id: f.g.id, ...f.o };
  });
  r('DELETE', '/api/variants/options/:id', ({ params }) => {
    const f = findOpt(D.variantGroups, 'variant_options', params.id); if (!f) return status(404, { error: 'Variant option not found' });
    f.g.variant_options.splice(f.g.variant_options.indexOf(f.o), 1); return status(204, null);
  });
  r('POST', '/api/modifiers/groups', ({ body }) => {
    const p = byId(D.products, body.product_id); if (!p || !body.name) return status(400, { error: 'product_id and name required' });
    const id = newId('mg'); const g = { id, product_id: p.id, business_id: D.BIZ, name: body.name, min_select: Number(body.min_select) || 0, max_select: body.max_select ?? null, sort_order: 0,
      modifier_options: (body.options || []).map((o, i) => ({ id: `${id}-o${i}`, name: o.name, price: Number(o.price) || 0, sort_order: i })) };
    D.modifierGroups.push(g); p.has_modifiers = true; return mg(g);
  });
  r('DELETE', '/api/modifiers/groups/:id', ({ params }) => {
    const i = D.modifierGroups.findIndex((g) => g.id === params.id); if (i < 0) return status(404, { error: 'Modifier group not found' });
    const [g] = D.modifierGroups.splice(i, 1); const p = byId(D.products, g.product_id); if (p && !D.modifierGroups.some((x) => x.product_id === p.id)) p.has_modifiers = false;
    return status(204, null);
  });
  r('POST', '/api/modifiers/options', ({ body }) => {
    const g = byId(D.modifierGroups, body.modifier_group_id); if (!g) return status(404, { error: 'Modifier group not found' });
    const o = { id: newId('mo'), name: body.name, price: Number(body.price) || 0, sort_order: g.modifier_options.length }; g.modifier_options.push(o);
    return { modifier_group_id: g.id, ...o };
  });
  r('DELETE', '/api/modifiers/options/:id', ({ params }) => {
    const f = findOpt(D.modifierGroups, 'modifier_options', params.id); if (!f) return status(404, { error: 'Modifier option not found' });
    f.g.modifier_options.splice(f.g.modifier_options.indexOf(f.o), 1); return status(204, null);
  });

  // ── Recipes list (routes/recipes.ts GET /): the stock area's recipes when it keeps them (D.ext.stock.recipes) ─────────
  r('GET', '/api/recipes', () => {
    const rec = (D.ext.stock && Array.isArray(D.ext.stock.recipes)) ? D.ext.stock.recipes : [];
    const ings = (D.ext.stock && D.ext.stock.ingredients) || [];
    return rec.map((x) => { const p = byId(D.products, x.product_id) || {}; const ing = ings.find((i) => i.id === x.ingredient_id) || {};
      return { id: x.id, product_id: x.product_id, ingredient_id: x.ingredient_id, quantity_per_serving: x.quantity_per_serving, unit: x.unit,
        products: { id: p.id, name: p.name }, ingredients: { id: ing.id, name: ing.name, unit: ing.unit, current_stock: ing.current_stock ?? 0 } }; });
  });

  // ── Discounts (routes/discounts.ts) ─────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/discounts', () => C.discounts.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)));
  const discCheck = (b, type, value) => (!['percentage', 'fixed'].includes(type) ? 'type must be percentage or fixed'
    : type === 'percentage' && !(value > 0 && value <= 100) ? 'Percentage discount must be between 1 and 100' : null);
  r('POST', '/api/discounts', ({ body }) => {
    if (!body.name || !body.type || body.value === undefined) return status(400, { error: 'name, type, and value are required' });
    const bad = discCheck(body, body.type, Number(body.value)); if (bad) return status(400, { error: bad });
    if (body.promo_code && C.discounts.some((d) => d.promo_code === body.promo_code)) return status(409, { error: 'Promo code already exists' });
    const d = { id: newId('d'), business_id: D.BIZ, name: body.name, type: body.type, value: Number(body.value), applies_to: body.applies_to ?? 'order', promo_code: body.promo_code || null,
      min_order_value: body.min_order_value ?? 0, max_uses: body.max_uses || null, used_count: 0, expires_at: body.expires_at || null, status: 'active', created_at: nowIso() };
    C.discounts.push(d); return d;
  });
  r('PUT', '/api/discounts/:id', ({ params, body }) => {
    const d = byId(C.discounts, params.id); if (!d) return status(404, { error: 'Discount not found' });
    const bad = discCheck(body, body.type ?? d.type, Number(body.value ?? d.value)); if (bad) return status(400, { error: bad });
    if (body.promo_code && C.discounts.some((x) => x.id !== d.id && x.promo_code === body.promo_code)) return status(409, { error: 'Promo code already exists' });
    for (const k of ['name', 'type', 'value', 'applies_to', 'status']) if (body[k] !== undefined) d[k] = body[k];
    if ('promo_code' in body) d.promo_code = body.promo_code || null; if ('min_order_value' in body) d.min_order_value = body.min_order_value ?? 0;
    if ('max_uses' in body) d.max_uses = body.max_uses || null; if ('expires_at' in body) d.expires_at = body.expires_at || null;
    return { ...d };
  });
  r('PATCH', '/api/discounts/:id/toggle', ({ params }) => { const d = byId(C.discounts, params.id); if (!d) return status(404, { error: 'Discount not found' });
    d.status = d.status === 'active' ? 'inactive' : 'active'; return { ...d }; });
  r('DELETE', '/api/discounts/:id', ({ params }) => { C.discounts = C.discounts.filter((d) => d.id !== params.id); return { success: true }; });

  // ── Offers (routes/offers.ts; the rules: @zaptill/core/offers cleanOffer) ──────────────────────────────────────────
  const ids = (v) => (Array.isArray(v) ? v.map(String).filter((x) => x.trim() !== '') : []);
  const clean = (b) => {
    const kinds = ['percent_off', 'amount_off', 'special_price', 'buy_get', 'spend_get', 'meal'];
    if (!kinds.includes(b.kind)) return { error: 'Choose what kind of offer this is.' };
    const name = String(b.name ?? '').trim().slice(0, 80); if (!name) return { error: 'Give the offer a name the cashier and the receipt will show.' };
    const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : null;
    const o = { name, kind: b.kind, value: r2(b.value), spend_type: b.spend_type === 'percent' ? 'percent' : 'amount',
      applies_to: ['all', 'products', 'categories'].includes(b.applies_to) ? b.applies_to : 'all', product_ids: ids(b.product_ids), category_ids: ids(b.category_ids),
      buy_qty: Math.max(0, Math.floor(Number(b.buy_qty) || 0)), get_qty: Math.max(0, Math.floor(Number(b.get_qty) || 0)), get_product_id: b.get_product_id ? String(b.get_product_id) : null,
      min_spend: Math.max(0, r2(b.min_spend)), meal_items: (b.meal_items || []).map((m) => ({ label: String(m.label ?? '').trim(), product_ids: ids(m.product_ids), category_ids: ids(m.category_ids),
        qty: Math.max(1, Math.floor(Number(m.qty) || 1)) })).filter((m) => m.product_ids.length || m.category_ids.length),
      start_date: /^\d{4}-\d{2}-\d{2}$/.test(b.start_date ?? '') ? b.start_date : null, end_date: /^\d{4}-\d{2}-\d{2}$/.test(b.end_date ?? '') ? b.end_date : null,
      days: days && days.length && days.length < 7 ? days : null, start_time: /^\d\d:\d\d/.test(b.start_time ?? '') ? b.start_time.slice(0, 5) : null,
      end_time: /^\d\d:\d\d/.test(b.end_time ?? '') ? b.end_time.slice(0, 5) : null, branch_ids: ids(b.branch_ids).length ? ids(b.branch_ids) : null, active: b.active !== false };
    if (o.start_date && o.end_date && o.end_date < o.start_date) return { error: 'The offer ends before it starts.' };
    if (!o.start_time !== !o.end_time) return { error: 'Give both a start and an end time, or neither.' };
    return { o };
  };
  const mayEdit = (o) => D.isOwner || (Array.isArray(o.branch_ids) && o.branch_ids.length === 1 && o.branch_ids[0] === D.me.branch_id);
  const offerOut = (o) => { const { deleted_at, ...x } = o; return { ...x, editable: mayEdit(o) }; };
  r('GET', '/api/offers', () => C.offers.filter((o) => !o.deleted_at && (D.isOwner || !o.branch_ids || o.branch_ids.includes(D.me.branch_id)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).map(offerOut));
  r('POST', '/api/offers', ({ body }) => {
    const c = clean(body); if (c.error) return status(400, { error: c.error });
    if (!D.isOwner) c.o.branch_ids = [D.me.branch_id];
    const o = { id: newId('of'), ...c.o, created_by_name: D.me.name, created_at: nowIso(), updated_at: nowIso(), deleted_at: null };
    C.offers.push(o); return offerOut(o);
  });
  r('PATCH', '/api/offers/:id', ({ params, body }) => {
    const o = C.offers.find((x) => x.id === params.id && !x.deleted_at); if (!o) return status(404, { error: 'Offer not found' });
    if (!mayEdit(o)) return status(403, { error: 'Only the owner changes an offer that runs at more than your branch.' });
    const c = clean({ ...o, ...body }); if (c.error) return status(400, { error: c.error });
    if (!D.isOwner) c.o.branch_ids = [D.me.branch_id];
    Object.assign(o, c.o, { updated_at: nowIso() }); return offerOut(o);
  });
  r('DELETE', '/api/offers/:id', ({ params }) => {
    const o = C.offers.find((x) => x.id === params.id && !x.deleted_at); if (!o) return status(404, { error: 'Offer not found' });
    if (!mayEdit(o)) return status(403, { error: 'Only the owner deletes an offer that runs at more than your branch.' });
    o.deleted_at = nowIso(); o.active = false; return { ok: true };
  });

  // ── Combo meals (routes/combos.ts) ──────────────────────────────────────────────────────────────────────────────────
  // `id, name, description, base_price, combo_price, status, image_url, combo_items(id, quantity, sort_order,
  // product(id, name, base_price, image_url))`. CombosPage reads `price` on a product (the real cloud sends only
  // base_price — see the report): the demo sends both, so the screen shows the item prices it means to.
  const comboOut = (p) => ({ id: p.id, name: p.name, description: p.description ?? null, base_price: p.base_price, combo_price: p.combo_price ?? p.base_price, status: p.status,
    image_url: p.image_url ?? null, combo_items: (C.comboItems[p.id] || []).map((ci) => { const x = byId(D.products, ci.product_id) || {};
      return { id: ci.id, quantity: ci.quantity, sort_order: ci.sort_order, product: { id: x.id, name: x.name, base_price: x.base_price, price: x.base_price, image_url: x.image_url ?? null } }; }) });
  const combos = () => D.products.filter((p) => p.is_combo);
  r('GET', '/api/combos', () => combos().sort((a, b) => a.name.localeCompare(b.name)).map(comboOut));
  r('GET', '/api/combos/:id', ({ params }) => { const p = combos().find((x) => x.id === params.id); return p ? comboOut(p) : status(404, { error: 'Combo not found' }); });
  const comboItems = (id, items) => { C.comboItems[id] = (items || []).map((it, i) => ({ id: `${id}-ci${i}`, product_id: it.product_id, quantity: it.quantity ?? 1, sort_order: i })); };
  r('POST', '/api/combos', ({ body }) => {
    if (!String(body.name ?? '').trim()) return status(400, { error: 'name is required' });
    if (!(Number(body.combo_price) > 0)) return status(400, { error: 'combo_price is required' });
    const cat = body.category_id || null; const id = newId('cb');
    D.products.push({ id, business_id: D.BIZ, name: body.name.trim(), description: body.description?.trim() || null, base_price: Number(body.combo_price), combo_price: Number(body.combo_price),
      is_combo: true, category_id: cat, categories: cat ? { name: (byId(D.categories, cat) || {}).name } : null, status: 'active', image_url: null, has_variants: false, has_modifiers: false,
      track_stock: false, barcode: null, plu_code: null, cost_price: null, sold_by: 'each', tax_type: 'B', created_at: nowIso(), updated_at: nowIso(), sort_order: D.products.length + 1 });
    comboItems(id, body.items); return comboOut(byId(D.products, id));
  });
  r('PATCH', '/api/combos/:id', ({ params, body }) => {
    const p = combos().find((x) => x.id === params.id); if (!p) return status(404, { error: 'Combo not found' });
    if (body.combo_price !== undefined && !(Number(body.combo_price) > 0)) return status(400, { error: 'combo_price must be more than 0' });
    if (body.name !== undefined) p.name = String(body.name).trim(); if (body.description !== undefined) p.description = body.description;
    if (body.combo_price !== undefined) { p.combo_price = Number(body.combo_price); p.base_price = Number(body.combo_price); }
    if (body.status !== undefined) p.status = body.status;
    return { id: p.id, name: p.name, base_price: p.base_price, combo_price: p.combo_price, status: p.status };
  });
  r('PUT', '/api/combos/:id/items', ({ params, body }) => {
    const p = combos().find((x) => x.id === params.id); if (!p) return status(404, { error: 'Combo not found' });
    comboItems(p.id, body.items); const o = comboOut(p);
    return { id: o.id, name: o.name, combo_price: o.combo_price, status: o.status, combo_items: o.combo_items };
  });
  r('DELETE', '/api/combos/:id', ({ params }) => { const i = D.products.findIndex((x) => x.id === params.id && x.is_combo); if (i >= 0) D.products.splice(i, 1);
    delete C.comboItems[params.id]; return status(204, null); });
};
