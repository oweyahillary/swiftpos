// Stock: inventory (stock levels, adjust, history), ingredients, suppliers and what is owed to them, purchase orders and
// goods received notes, transfers and requests between branches, stock counts, wastage and expiry. Written from the real
// routes: apps/server/src/routes/inventory.ts, stock.ts, payables.ts, stockTakes.ts, wastage.ts, batches.ts (and the
// rules in lib/payables.ts, lib/stockTakeRules.ts, lib/wastage.ts, lib/batches.ts). The demo's stock is built here from
// D (D.ext.stock), by D.biz: Mama Lishe Grill (ingredients, bottled drinks) or Kijani Basket (shelf products, supplies).
// The scenario may ask for a state: scenario.stock = 'count-review' (a count handed in, waiting for the owner).
const { status, r2, byId } = require('./util.cjs');

module.exports = (r, D) => {
  const S = D.ext.stock = build(D);
  const today = D.ymd(D.now);
  const nowIso = () => D.iso(new Date(D.now.getTime() + (S.tick += 37000)));   // writes during a lesson: a little later each
  const day = (ago) => D.ymd(D.at(ago, 12, 0));
  const branchName = (id) => (D.branches.find((b) => b.id === id) || {}).name || 'Unknown';
  const product = (id) => D.products.find((p) => p.id === id);
  const ingredient = (id) => S.ingredients.find((i) => i.id === id);
  // The branch a call is about: ?branch_id, else the person's (a manager's own; the owner's picked one, from the scenario).
  const eff = (q = {}) => (q.branch_id && q.branch_id !== 'all' ? q.branch_id
    : !D.isOwner ? D.me.branch_id : D.scenario.branch && D.scenario.branch !== 'all' ? D.scenario.branch : null);
  const actor = () => ({ id: D.me.id, name: D.me.name });

  // ── Inventory (routes/inventory.ts) ────────────────────────────────────────────────────────────────────────────────
  const prodJoin = (p) => ({ id: p.id, name: p.name, image_url: p.image_url, track_stock: p.track_stock, status: p.status, business_id: D.BIZ,
    categories: { name: p.categories.name, color: (D.categories.find((c) => c.id === p.category_id) || {}).color || null } });
  const levelRow = (l) => ({ ...l, products: prodJoin(product(l.product_id)) });
  r('GET', '/api/inventory', ({ q }) => {
    const b = eff(q);
    const rows = [...S.levels.values()].filter((l) => (!b || l.branch_id === b) && product(l.product_id)?.status === 'active').map(levelRow);
    rows.sort((a, z) => a.quantity - z.quantity);
    if (!b) return rows;
    const has = new Set(rows.map((x) => x.product_id));
    const unstocked = D.products.filter((p) => p.status === 'active' && !has.has(p.id))
      .map((p) => ({ id: null, product_id: p.id, quantity: 0, low_stock_threshold: 5, products: prodJoin(p), _unstocked: true }));
    return [...rows, ...unstocked];
  });
  r('GET', '/api/inventory/movements', ({ q }) => {
    const b = eff(q); const lim = Math.min(Number(q.limit) || 50, 500);
    const keys = [...S.levels.keys()].filter((k) => (!q.product_id || k.startsWith(q.product_id + '|')) && (!b || k.endsWith('|' + b)));
    return keys.flatMap((k) => pMoves(k)).sort((a, z) => z.created_at.localeCompare(a.created_at)).slice(0, lim)
      .map((m) => ({ ...m, products: { name: product(m.product_id).name, business_id: D.BIZ } }));
  });
  r('POST', '/api/inventory/adjust', ({ body }) => {
    const { product_id, branch_id, type, quantity, notes } = body;
    if (!product_id || !branch_id || !type || quantity === undefined) return status(400, { error: 'product_id, branch_id, type, and quantity are required' });
    const p = product(product_id); if (!p) return status(404, { error: 'Product not found' });
    const l = level(product_id, branch_id); const cur = l.quantity; let nq; let ch;
    if (type === 'correction') { nq = Number(quantity); ch = nq - cur; }
    else if (type === 'restock') { ch = Math.abs(Number(quantity)); nq = cur + ch; }
    else if (type === 'write_off') { ch = -Math.abs(Number(quantity)); nq = Math.max(0, cur + ch); }
    else return status(400, { error: 'type must be restock, write_off, or correction' });
    pMoves(l.key);
    l.quantity = r2(nq); l.updated_at = nowIso();
    pushMove(l.key, { movement_type: type, quantity_change: r2(ch), quantity_after: l.quantity, notes: notes ?? null, created_by: D.isOwner ? null : D.me.id });
    if (type === 'restock' && (body.expiry_date || body.batch_no)) addBatch('product', product_id, branch_id, Math.abs(ch), body.expiry_date || null, body.batch_no || null, 'restock', notes || null);
    const { key, ...stockLevel } = l;
    return { stockLevel, previousQty: cur, newQty: l.quantity, quantityChange: r2(ch) };
  });
  r('PATCH', '/api/inventory/:product_id/threshold', ({ params, body }) => {
    const t = Number(body.low_stock_threshold);
    if (body.low_stock_threshold === '' || body.low_stock_threshold == null || !Number.isFinite(t) || t < 0) return status(400, { error: 'low_stock_threshold must be a number >= 0' });
    if (!product(params.product_id)) return status(404, { error: 'Product not found' });
    const l = level(params.product_id, body.branch_id); l.low_stock_threshold = t; l.updated_at = nowIso();
    const { key, ...row } = l; return row;
  });

  // ── Ingredients (routes/stock.ts) ──────────────────────────────────────────────────────────────────────────────────
  const shapeIng = (i, b) => {
    const levels = [...S.ilevels.values()].filter((l) => l.ingredient_id === i.id);
    const branch_stock = levels.filter((l) => !b || l.branch_id === b).map(({ key, ...l }) => l);
    if (b) { const l = levels.find((x) => x.branch_id === b); return { ...i, current_stock: Number(l?.current_stock ?? 0), reorder_level: Number(l?.reorder_level ?? 0), branch_stock }; }
    return { ...i, current_stock: r2(levels.reduce((s, l) => s + l.current_stock, 0)), reorder_level: 0, branch_stock };
  };
  r('GET', '/api/stock/ingredients', ({ q }) => {
    const b = eff(q);
    return S.ingredients.filter((i) => (!q.status || i.status === q.status) && (!q.category || i.category === q.category)
      && (q.packaging !== 'true' || i.is_packaging) && (q.packaging !== 'false' || !i.is_packaging))
      .sort((a, z) => String(a.category).localeCompare(String(z.category)) || a.name.localeCompare(z.name)).map((i) => shapeIng(i, b));
  });
  r('POST', '/api/stock/ingredients', ({ body }) => {
    if (!body.name?.trim()) return status(400, { error: 'name is required' });
    if (!body.unit?.trim()) return status(400, { error: 'unit is required' });
    const row = { id: 'ing-new-' + (S.ingredients.length + 1), business_id: D.BIZ, name: body.name.trim(), category: body.category?.trim() || null, unit: body.unit.trim(),
      unit_cost: body.unit_cost != null && body.unit_cost !== '' ? Number(body.unit_cost) : null, status: 'active', notes: body.notes?.trim() || null,
      created_at: nowIso(), updated_at: nowIso(), is_packaging: !!body.is_packaging };
    S.ingredients.push(row); return { __status: 201, json: row };
  });
  r('PATCH', '/api/stock/ingredients/:id', ({ params, body }) => {
    const i = ingredient(params.id); if (!i) return status(404, { error: 'Ingredient not found' });
    for (const k of ['name', 'category', 'unit', 'notes', 'status']) if (body[k] !== undefined) i[k] = typeof body[k] === 'string' ? body[k].trim() || (k === 'category' || k === 'notes' ? null : body[k]) : body[k];
    if (body.unit_cost !== undefined) i.unit_cost = body.unit_cost != null && body.unit_cost !== '' ? Number(body.unit_cost) : null;
    if (body.is_packaging !== undefined) i.is_packaging = !!body.is_packaging;
    i.updated_at = nowIso(); return i;
  });
  r('POST', '/api/stock/ingredients/:id/adjust', ({ params, body }) => {
    const { branch_id, type, quantity, notes } = body;
    if (!branch_id) return status(400, { error: 'branch_id is required' });
    if (!['add', 'remove', 'set'].includes(type)) return status(400, { error: 'type must be add, remove, or set' });
    if (quantity == null || quantity < 0) return status(400, { error: 'quantity must be >= 0' });
    if (!ingredient(params.id)) return status(404, { error: 'Ingredient not found' });
    const l = ilevel(params.id, branch_id); iMoves(l.key); const cur = l.current_stock;
    const target = type === 'add' ? cur + Number(quantity) : type === 'remove' ? Math.max(0, cur - Number(quantity)) : Number(quantity);
    const delta = r2(target - cur); l.current_stock = r2(target); l.updated_at = nowIso();
    pushIMove(l.key, { movement_type: 'adjustment', quantity_change: delta, quantity_after: l.current_stock, notes: notes?.trim() || `Manual ${type}` });
    if (type === 'add' && delta > 0 && (body.expiry_date || body.batch_no)) addBatch('ingredient', params.id, branch_id, delta, body.expiry_date || null, body.batch_no || null, 'restock', notes || null);
    return { ingredient_id: params.id, branch_id, current_stock: l.current_stock };
  });
  r('PATCH', '/api/stock/ingredients/:id/reorder', ({ params, body }) => {
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (body.reorder_level == null || Number(body.reorder_level) < 0) return status(400, { error: 'reorder_level must be >= 0' });
    const l = ilevel(params.id, body.branch_id); l.reorder_level = Number(body.reorder_level); l.updated_at = nowIso();
    return { ingredient_id: params.id, branch_id: body.branch_id, current_stock: l.current_stock, reorder_level: l.reorder_level };
  });
  r('GET', '/api/stock/ingredients/:id/movements', ({ params, q }) => {
    const b = eff(q); const lim = Math.min(Number(q.limit) || 50, 200);
    const keys = [...S.ilevels.keys()].filter((k) => k.startsWith(params.id + '|') && (!b || k.endsWith('|' + b)));
    return keys.flatMap((k) => iMoves(k)).sort((a, z) => z.created_at.localeCompare(a.created_at)).slice(0, lim);
  });

  // ── Suppliers ──────────────────────────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/stock/suppliers', ({ q }) => D.suppliers.filter((s) => !q.status || s.status === q.status).slice().sort((a, z) => a.name.localeCompare(z.name)));
  r('POST', '/api/stock/suppliers', ({ body }) => {
    if (!body.name) return status(400, { error: 'name is required' });
    const s = { id: 'su-new-' + (D.suppliers.length + 1), business_id: D.BIZ, name: body.name, contact_name: body.contact_name || null, email: body.email || null,
      phone: body.phone || null, address: body.address || null, notes: body.notes || null, status: 'active', created_at: nowIso(), updated_at: nowIso() };
    D.suppliers.push(s); return { __status: 201, json: s };
  });
  r('PATCH', '/api/stock/suppliers/:id', ({ params, body }) => {
    const s = byId(D.suppliers, params.id); if (!s) return status(404, { error: 'Supplier not found' });
    for (const k of ['name', 'contact_name', 'email', 'phone', 'address', 'notes', 'status']) s[k] = body[k];
    s.updated_at = nowIso(); return s;
  });
  r('DELETE', '/api/stock/suppliers/:id', ({ params }) => { const s = byId(D.suppliers, params.id); if (s) { s.status = 'inactive'; s.updated_at = nowIso(); } return { __status: 204, json: null }; });

  // ── Purchase orders and goods received ─────────────────────────────────────────────────────────────────────────────
  const poOut = (po) => ({ ...po, suppliers: po.supplier_id ? { id: po.supplier_id, name: byId(D.suppliers, po.supplier_id).name } : null,
    purchase_order_items: po.purchase_order_items.map((it) => ({ ...it, ingredients: { id: it.ingredient_id, name: ingredient(it.ingredient_id).name, unit: ingredient(it.ingredient_id).unit } })),
    total_amount: r2(po.purchase_order_items.reduce((s, it) => s + it.unit_cost * it.quantity_ordered, 0)) });
  r('GET', '/api/stock/purchase-orders', ({ q }) => {
    const b = eff(q);
    return S.pos.filter((po) => !po.deleted_at && (!q.status || po.status === q.status) && (!q.supplier_id || po.supplier_id === q.supplier_id) && (!b || po.branch_id === b))
      .sort((a, z) => z.created_at.localeCompare(a.created_at)).slice(0, Math.min(Number(q.limit) || 50, 200)).map(poOut);
  });
  r('GET', '/api/stock/purchase-orders/:id', ({ params }) => { const po = byId(S.pos, params.id); return po && !po.deleted_at ? poOut(po) : status(404, { error: 'Purchase order not found' }); });
  r('POST', '/api/stock/purchase-orders', ({ body }) => {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (!items.length) return status(400, { error: 'At least one item is required' });
    if (items.some((i) => !ingredient(i.ingredient_id))) return status(400, { error: 'An item is not in this business\'s ingredients.' });
    const po = newPO(body.branch_id, body.supplier_id || null, D.now, body.expected_date || null, body.notes || null, 'draft',
      items.map((i) => [i.ingredient_id, Number(i.quantity_ordered), Number(i.unit_cost ?? 0)]), nowIso());
    const { suppliers, ...row } = poOut(po);
    return { __status: 201, json: { ...row, purchase_order_items: po.purchase_order_items } };
  });
  r('PATCH', '/api/stock/purchase-orders/:id', ({ params, body }) => {
    const po = byId(S.pos, params.id); if (!po) return status(404, { error: 'Purchase order not found' });
    if (po.status === 'cancelled') return status(409, { error: 'Cannot modify a cancelled purchase order' });
    if (body.status === 'cancelled') return status(409, { error: 'Use POST /purchase-orders/:id/cancel to cancel a PO' });
    for (const k of ['status', 'notes', 'expected_date', 'supplier_id']) if (body[k] !== undefined) po[k] = body[k];
    po.updated_at = nowIso(); const { purchase_order_items, ...row } = po; return row;
  });
  r('POST', '/api/stock/purchase-orders/:id/cancel', ({ params, body }) => {
    const po = byId(S.pos, params.id); if (!po) return status(404, { error: 'Purchase order not found' });
    if (po.status === 'cancelled') return status(409, { error: 'Already cancelled' });
    if (po.status === 'received') return status(409, { error: 'Cannot cancel a fully-received PO' });
    if (po.status === 'draft') return status(409, { error: 'Delete draft POs instead of cancelling' });
    const note = body.reason?.trim() ? `[Cancelled] ${body.reason.trim()}` : '[Cancelled]';
    po.notes = po.notes ? `${po.notes}\n${note}` : note; po.status = 'cancelled'; po.updated_at = nowIso();
    const { purchase_order_items, ...row } = po; return row;
  });
  r('DELETE', '/api/stock/purchase-orders/:id', ({ params }) => {
    const po = byId(S.pos, params.id); if (!po) return status(404, { error: 'Purchase order not found' });
    if (po.status !== 'draft') return status(409, { error: 'Only draft purchase orders can be deleted' });
    po.deleted_at = nowIso(); return { __status: 204, json: null };
  });
  const grnOut = (g) => ({ ...g, purchase_orders: g.purchase_order_id ? { po_number: byId(S.pos, g.purchase_order_id).po_number } : null,
    grn_items: g.grn_items.map((i) => ({ ...i, ingredients: { name: ingredient(i.ingredient_id).name, unit: ingredient(i.ingredient_id).unit } })) });
  r('GET', '/api/stock/grn', ({ q }) => {
    const b = eff(q);
    return S.grns.filter((g) => (!q.purchase_order_id || g.purchase_order_id === q.purchase_order_id) && (!b || g.branch_id === b))
      .sort((a, z) => z.created_at.localeCompare(a.created_at)).slice(0, Math.min(Number(q.limit) || 50, 200)).map(grnOut);
  });
  r('POST', '/api/stock/grn', ({ body }) => {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!body.branch_id) return status(400, { error: 'branch_id is required' });
    if (!items.length) return status(400, { error: 'At least one item is required' });
    if (items.some((i) => !ingredient(i.ingredient_id))) return status(400, { error: 'An item is not in this business\'s ingredients.' });
    const g = receive(body.branch_id, body.purchase_order_id || null, items.map((i) => [i.ingredient_id, Number(i.quantity_received), i.unit_cost != null ? Number(i.unit_cost) : null, i.expiry_date, i.batch_no]),
      nowIso(), body.notes || null, D.me.id);
    return { __status: 201, json: { ...g, grn_items: g.grn_items } };
  });

  // ── Transfers ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const trOut = (t) => ({ ...t, from_branch_name: branchName(t.from_branch_id), to_branch_name: branchName(t.to_branch_id),
    stock_transfer_items: t.stock_transfer_items.map((i) => ({ ...i, products: { name: product(i.product_id).name } })) });
  r('GET', '/api/stock/transfers', ({ q }) => {
    const b = eff(q);
    return S.transfers.filter((t) => (!q.status || t.status === q.status) && (!b || t.from_branch_id === b || t.to_branch_id === b))
      .sort((a, z) => z.created_at.localeCompare(a.created_at)).slice(0, Math.min(Number(q.limit) || 50, 200)).map(trOut);
  });
  r('POST', '/api/stock/transfers', ({ body }) => {
    const { from_branch_id: f, to_branch_id: t } = body;
    if (!f || !t) return status(400, { error: 'from_branch_id and to_branch_id are required' });
    if (f === t) return status(400, { error: 'Source and destination branches must be different' });
    const items = (body.items || []).map((i) => ({ product_id: i.product_id, quantity: Number(i.quantity) })).filter((i) => i.product_id && i.quantity > 0);
    if (!items.length) return status(400, { error: 'Every item needs a product and a quantity greater than zero' });
    const tr = newTransfer(f, t, body.notes || null, items, D.me.id, nowIso());
    return { __status: 201, json: { ...tr, stock_transfer_items: tr.stock_transfer_items.map(({ id, quantity_received, ...i }) => i) } };
  });
  r('PATCH', '/api/stock/transfers/:id/status', ({ params, body }) => {
    const t = byId(S.transfers, params.id); if (!t) return status(404, { error: 'Transfer not found' });
    const to = body.status; const allowed = { pending: ['in_transit', 'cancelled'], in_transit: ['received', 'cancelled'], received: [], cancelled: [] }[t.status] || [];
    if (!['in_transit', 'received', 'cancelled'].includes(to)) return status(400, { error: "status must be 'in_transit', 'received' or 'cancelled'" });
    if (!allowed.includes(to)) return status(409, { error: allowed.length ? `A transfer that is '${t.status}' can only become ${allowed.map((a) => `'${a}'`).join(' or ')}.` : `This transfer is '${t.status}', which is final. Correct it with a stock adjustment instead.`, code: 'invalid_transition', from: t.status, to });
    const at = nowIso();
    if (to === 'in_transit') { for (const i of t.stock_transfer_items) moveProduct(i.product_id, t.from_branch_id, -i.quantity, 'transfer_out', `Transfer ${t.transfer_number} → ${t.to_branch_id}`, at); t.despatched_by = D.me.id; t.despatched_at = at; }
    if (to === 'received') {
      if (t.despatched_by === D.me.id && !body.allow_same_user) return status(409, { error: 'You despatched this transfer, so someone else should confirm it arrived. If nobody else is available, resend with allow_same_user: true — it will be recorded.', code: 'same_user_receipt' });
      for (const i of t.stock_transfer_items) {
        const got = Array.isArray(body.received_items) ? Number((body.received_items.find((x) => x.product_id === i.product_id) || {}).quantity_received ?? 0) : i.quantity;
        if (!(got >= 0 && got <= i.quantity)) return status(400, { error: `Received quantity must be between 0 and the sent quantity (${i.quantity}) for every line.`, code: 'invalid_received_qty' });
      }
      for (const i of t.stock_transfer_items) {
        const got = Array.isArray(body.received_items) ? Number((body.received_items.find((x) => x.product_id === i.product_id) || {}).quantity_received ?? 0) : i.quantity;
        i.quantity_received = got; if (got > 0) moveProduct(i.product_id, t.to_branch_id, got, 'transfer_in', `Transfer ${t.transfer_number} ← ${t.from_branch_id}`, at);
      }
      if (body.receipt_note && String(body.receipt_note).trim()) t.receipt_note = String(body.receipt_note).trim();
      t.received_by = D.me.id; t.received_at = at;
    }
    if (to === 'cancelled') {
      if (!body.reason || !String(body.reason).trim()) return status(400, { error: 'A cancellation reason is required', code: 'reason_required' });
      if (t.status === 'in_transit') for (const i of t.stock_transfer_items) moveProduct(i.product_id, t.from_branch_id, i.quantity, 'transfer_in', `Transfer ${t.transfer_number} CANCELLED — returned to source`, at);
      t.cancelled_by = D.me.id; t.cancelled_at = at; t.cancel_reason = String(body.reason).trim();
    }
    t.status = to; t.updated_at = at;
    const { stock_transfer_items, ...row } = t; return row;
  });

  // ── Other branches and requests (A564) ─────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/stock/other-branches', ({ q }) => {
    const own = eff(q);
    if (D.isOwner && !own && D.scenario.branch === 'mine') return status(400, { error: 'Pick one of your branches to check the others.' });
    const term = String(q.q || '').trim().toLowerCase();
    if (!q.product_id && term.length < 2) return status(400, { error: 'Type at least 2 letters of the item.', code: 'SEARCH_TOO_SHORT' });
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 50);
    const found = D.products.filter((p) => p.status === 'active' && p.track_stock && (q.product_id ? p.id === q.product_id : p.name.toLowerCase().includes(term)))
      .sort((a, z) => a.name.localeCompare(z.name));
    const others = D.branches.filter((b) => b.id !== own && b.status !== 'inactive').sort((a, z) => a.name.localeCompare(z.name));
    return { branch_id: own, truncated: found.length > limit, products: found.slice(0, limit).map((p) => ({ product_id: p.id, name: p.name, sold_by: p.sold_by ?? null,
      branches: others.map((b) => { const l = S.levels.get(`${p.id}|${b.id}`);
        return { branch_id: b.id, branch_name: b.name, quantity: l ? l.quantity : 0, qty_pieces: null, updated_at: l ? l.updated_at : null, counting: false }; }) })) };
  });
  const reqOut = (x) => ({ ...x, from_branch_name: branchName(x.from_branch_id), to_branch_name: branchName(x.to_branch_id), product_name: product(x.product_id).name });
  r('GET', '/api/stock/requests', ({ q }) => {
    const own = eff(q);
    const rows = S.requests.filter((x) => (!q.status || x.status === q.status) && (!own || x.from_branch_id === own || x.to_branch_id === own))
      .sort((a, z) => z.requested_at.localeCompare(a.requested_at)).slice(0, Math.min(Math.max(Number(q.limit) || 50, 1), 200));
    return { branch_id: own, incoming_open: rows.filter((x) => x.status === 'requested' && (!own || x.from_branch_id === own)).length, requests: rows.map(reqOut) };
  });
  r('GET', '/api/stock/requests/count', ({ q }) => { const own = eff(q); return { incoming: S.requests.filter((x) => x.status === 'requested' && (!own || x.from_branch_id === own)).length }; });
  r('POST', '/api/stock/requests', ({ body, q }) => {
    const to = body.to_branch_id || eff(q); const from = body.from_branch_id;
    if (!to) return status(400, { error: 'Choose the branch the stock is for.', code: 'TO_BRANCH_REQUIRED' });
    if (!from || !body.product_id) return status(400, { error: 'from_branch_id and product_id are required' });
    if (from === to) return status(400, { error: 'Ask another branch — this is the branch the stock is for.', code: 'SAME_BRANCH' });
    const qty = Number(body.quantity); if (!(qty > 0)) return status(400, { error: 'Ask for a quantity above 0.', code: 'INVALID_QUANTITY' });
    if (S.requests.some((x) => x.status === 'requested' && x.from_branch_id === from && x.to_branch_id === to && x.product_id === body.product_id))
      return status(409, { error: 'This branch already asked them for this item — wait for their answer, or cancel it first.', code: 'ALREADY_REQUESTED' });
    const x = newRequest(from, to, body.product_id, qty, typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 300) : null, 'requested', actor(), nowIso());
    return { __status: 201, json: reqOut(x) };
  });
  for (const step of ['accept', 'decline', 'cancel']) r('POST', `/api/stock/requests/:id/${step}`, ({ params, body }) => {
    const x = byId(S.requests, params.id); if (!x) return status(404, { error: 'Request not found' });
    if (x.status !== 'requested') return status(409, { error: 'This request was already answered.', code: 'ALREADY_DECIDED', status: x.status });
    const at = nowIso(); const by = { decided_by: D.me.id, decided_by_name: D.me.name, decided_at: at };
    if (step === 'decline') { const why = String(body.reason || '').trim(); if (!why) return status(400, { error: 'Say why it is declined.', code: 'REASON_REQUIRED' });
      Object.assign(x, by, { status: 'declined', decline_reason: why.slice(0, 300) }); return reqOut(x); }
    if (step === 'cancel') { Object.assign(x, by, { status: 'cancelled' }); return reqOut(x); }
    const sent = body.quantity === undefined || body.quantity === null || body.quantity === '' ? x.quantity : Number(body.quantity);
    if (!(sent > 0)) return status(400, { error: 'Send a quantity above 0.', code: 'INVALID_QUANTITY' });
    const onHand = level(x.product_id, x.from_branch_id).quantity;
    if (onHand < sent) return status(409, { error: `This branch holds ${onHand} — send that or less, or decline.`, code: 'NOT_ENOUGH_STOCK', on_hand: onHand });
    const t = newTransfer(x.from_branch_id, x.to_branch_id, `Asked for by ${x.requested_by_name}${x.note ? `: ${x.note}` : ''}`, [{ product_id: x.product_id, quantity: sent }], D.me.id, at);
    moveProduct(x.product_id, x.from_branch_id, -sent, 'transfer_out', `Transfer ${t.transfer_number} → ${x.to_branch_id}`, at);
    Object.assign(t, { status: 'in_transit', despatched_by: D.me.id, despatched_at: at });
    Object.assign(x, by, { status: 'accepted', sent_quantity: sent, transfer_id: t.id });
    return { ...reqOut(x), transfer: { id: t.id, transfer_number: t.transfer_number, status: 'in_transit' } };
  });

  // ── Supplier accounts (routes/payables.ts) ─────────────────────────────────────────────────────────────────────────
  const deliveriesOf = (sid) => S.grns.filter((g) => g.purchase_order_id && byId(S.pos, g.purchase_order_id).supplier_id === sid)
    .sort((a, z) => z.received_date.localeCompare(a.received_date))
    .map((g) => ({ id: g.id, grn_number: g.grn_number, received_date: g.received_date, branch_id: g.branch_id, po_number: byId(S.pos, g.purchase_order_id).po_number, value: grnValue(g.grn_items) }));
  r('GET', '/api/payables/summary', () => {
    const suppliers = D.suppliers.slice().sort((a, z) => a.name.localeCompare(z.name)).map((s) => ({ id: s.id, name: s.name, status: s.status,
      ...position(S.bills.filter((b) => b.supplier_id === s.id), S.payments.filter((p) => p.supplier_id === s.id), S.returns.filter((x) => x.supplier_id === s.id), today) }));
    const total = (k) => r2(suppliers.reduce((x, s) => x + Math.max(0, s[k]), 0));
    return { today, owed: total('balance'), overdue: total('overdue'), dueSoon: total('dueSoon'), suppliers };
  });
  r('GET', '/api/payables/suppliers/:id', ({ params }) => {
    const s = byId(D.suppliers, params.id); if (!s) return status(404, { error: 'Supplier not found' });
    const B = S.bills.filter((b) => b.supplier_id === s.id).sort((a, z) => z.bill_date.localeCompare(a.bill_date));
    const P = S.payments.filter((p) => p.supplier_id === s.id).sort((a, z) => z.paid_on.localeCompare(a.paid_on));
    const R = S.returns.filter((x) => x.supplier_id === s.id);
    const billed = new Set(B.filter((b) => b.status !== 'void' && b.grn_id).map((b) => b.grn_id));
    return { supplier: { id: s.id, name: s.name, phone: s.phone, email: s.email, status: s.status }, today, position: position(B, P, R, today),
      bills: B.map((b) => ({ ...b, ...billView(b, P, today) })), payments: P, returns: R, statement: statement(B, P, R),
      unbilled: deliveriesOf(s.id).filter((d) => !billed.has(d.id)) };
  });
  r('GET', '/api/payables/returns', () => S.returns);
  r('POST', '/api/payables/bills', ({ body }) => {
    const s = byId(D.suppliers, body.supplier_id); if (!s) return status(400, { error: 'Choose the supplier.' });
    const grn = body.grn_id ? deliveriesOf(s.id).find((d) => d.id === body.grn_id) : null;
    if (body.grn_id && !grn) return status(400, { error: 'That delivery is not from this supplier.', code: 'GRN_NOT_SUPPLIER' });
    const amount = amountOf(body.amount ?? (grn ? grn.value : null)); if (amount === null) return status(400, { error: 'Enter the bill amount (more than 0).', code: 'BAD_AMOUNT' });
    const billDate = /^\d{4}-\d{2}-\d{2}$/.test(body.bill_date || '') ? body.bill_date : today; const terms = Number(body.terms_days);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(body.due_date || '') ? body.due_date : Number.isInteger(terms) && terms >= 0 ? addDays(billDate, terms) : null;
    const b = newBill(s.id, grn ? grn.branch_id : body.branch_id || null, body.invoice_number?.trim() || null, billDate, due, amount, grn ? grn.id : null, body.note?.trim() || null, nowIso(), D.me.name);
    return { __status: 201, json: b };
  });
  r('POST', '/api/payables/bills/:id/void', ({ params, body }) => {
    const b = byId(S.bills, params.id); if (!b) return status(404, { error: 'Bill not found' });
    if (S.payments.some((p) => p.bill_id === b.id && !p.voided_at)) return status(409, { error: 'Payments are recorded against this bill — void them first.', code: 'BILL_HAS_PAYMENTS' });
    if (!String(body.reason || '').trim()) return status(400, { error: 'Say why the bill is voided.', code: 'REASON_REQUIRED' });
    Object.assign(b, { status: 'void', voided_at: nowIso(), voided_by_name: D.me.name, void_reason: String(body.reason).trim() }); return { status: 'void' };
  });
  r('POST', '/api/payables/payments', ({ body }) => {
    const s = byId(D.suppliers, body.supplier_id); if (!s) return status(400, { error: 'Choose the supplier.' });
    const amount = amountOf(body.amount); if (amount === null) return status(400, { error: 'Enter the amount paid (more than 0).', code: 'BAD_AMOUNT' });
    const method = String(body.method || '').toLowerCase().replace(/[\s-]/g, ''); if (!['cash', 'mpesa', 'bank', 'cheque', 'other'].includes(method)) return status(400, { error: 'Choose how it was paid: cash, M-Pesa, bank, cheque or other.', code: 'BAD_METHOD' });
    if (body.bill_id) { const b = byId(S.bills, body.bill_id); if (!b) return status(400, { error: 'That bill is not this supplier\'s.' });
      const v = billView(b, S.payments, today); if (v.due <= 0) return status(409, { error: 'That bill is already paid.', code: 'OVERPAY' });
      if (amount > v.due + 0.004) return status(409, { error: `That is more than the bill still owes (${v.due.toFixed(2)}). Pay the rest on account.`, code: 'OVERPAY' }); }
    const p = newPayment(s.id, body.bill_id || null, amount, method, body.reference?.trim() || null, /^\d{4}-\d{2}-\d{2}$/.test(body.paid_on || '') ? body.paid_on : today, nowIso(), D.me.name);
    return { __status: 201, json: p };
  });
  r('POST', '/api/payables/payments/:id/void', ({ params, body }) => {
    const p = byId(S.payments, params.id); if (!p || p.voided_at) return status(404, { error: 'Payment not found, or already voided.' });
    Object.assign(p, { voided_at: nowIso(), voided_by_name: D.me.name, void_reason: String(body.reason || '').trim() }); return { voided: true };
  });

  // ── Stock counts (routes/stockTakes.ts) ────────────────────────────────────────────────────────────────────────────
  const takeList = (t) => ({ id: t.id, branch_id: t.branch_id, ref: t.ref, status: t.status, freeze_sales: t.freeze_sales, note: t.note, started_at: t.started_at,
    started_by_name: t.started_by_name, submitted_at: t.submitted_at, posted_at: t.posted_at, posted_by_name: t.posted_by_name, cancelled_at: t.cancelled_at,
    summary: t.summary, branches: { name: branchName(t.branch_id) }, freeze: t.freeze_sales });
  r('GET', '/api/stock-takes', ({ q }) => { const b = eff(q); return S.takes.filter((t) => !b || t.branch_id === b).sort((a, z) => z.started_at.localeCompare(a.started_at)).slice(0, 60).map(takeList); });
  r('POST', '/api/stock-takes', ({ body }) => {
    const b = body.branch_id || eff(); if (!b) return status(400, { error: 'Choose the branch to count.' });
    const open = S.takes.find((x) => x.branch_id === b && ['counting', 'review'].includes(x.status));
    if (open) return status(409, { error: `${open.ref} is still open at ${branchName(b)}. Finish or cancel it first.`, code: 'COUNT_OPEN', id: open.id });
    const t = newTake(b, body, actor(), nowIso());
    if (!t) return status(400, { error: 'Nothing to count — no stocked items match. Choose categories or items, or include ingredients.', code: 'NOTHING_TO_COUNT' });
    return { __status: 201, json: { id: t.id, ref: t.ref, items: t.lines.length, freeze: t.freeze_sales } };
  });
  r('GET', '/api/stock-takes/:id', ({ params }) => {
    const t = byId(S.takes, params.id); if (!t) return status(404, { error: 'Count not found' });
    const lines = ['counting', 'review'].includes(t.status) ? t.lines.map(preview) : t.lines;
    const sm = summarise(lines);
    return { ...takeList(t), scope: t.scope, submitted_by_name: t.submitted_by_name, business_id: D.BIZ, freeze: t.freeze_sales, can_review: true,
      progress: { items: sm.items, counted: sm.counted, not_counted: sm.notCounted }, summary: t.summary ?? sm, lines, branch_name: branchName(t.branch_id) };
  });
  // After /:id (the later route wins): "active" is not a count's id.
  r('GET', '/api/stock-takes/active', ({ q }) => {
    const b = eff(q); const t = b && S.takes.find((x) => x.branch_id === b && ['counting', 'review'].includes(x.status)); if (!t) return null;
    return { id: t.id, ref: t.ref, status: t.status, freeze: t.freeze_sales, started_at: t.started_at, started_by_name: t.started_by_name, items: t.lines.length,
      not_counted: t.lines.filter((l) => l.counted_qty === null).length, frozen_product_ids: [] };
  });
  r('POST', '/api/stock-takes/:id/count', ({ params, body }) => {
    const t = byId(S.takes, params.id); if (!t) return status(404, { error: 'Count not found' });
    if (t.status !== 'counting') return status(409, { error: t.status === 'review' ? 'This count has been handed in for review.' : 'This count is closed.', code: 'NOT_COUNTING' });
    const at = nowIso(); let saved = 0;
    for (const c of body.counts || []) {
      const l = t.lines.find((x) => x.id === c.line_id); if (!l) continue;
      if (c.qty === null || c.qty === '' || c.qty === undefined) Object.assign(l, { counted_qty: null, expected_qty: null, counted_at: null, counted_by_name: null });
      else Object.assign(l, { counted_qty: r2(Number(c.qty)), expected_qty: held(l), counted_at: at, counted_by_name: D.me.name });
      saved++;
    }
    return { saved, counted_at: at };
  });
  r('POST', '/api/stock-takes/:id/submit', ({ params }) => {
    const t = byId(S.takes, params.id); if (!t) return status(404, { error: 'Count not found' });
    if (t.status !== 'counting') return status(409, { error: 'Only a count in progress can be handed in.', code: 'NOT_COUNTING' });
    if (!t.lines.some((l) => l.counted_qty !== null)) return status(400, { error: 'Count at least one item first.', code: 'NOTHING_COUNTED' });
    Object.assign(t, { status: 'review', submitted_at: nowIso(), submitted_by_name: D.me.name }); return { status: 'review' };
  });
  r('POST', '/api/stock-takes/:id/recount', ({ params, body }) => {
    const t = byId(S.takes, params.id); if (!t || t.status !== 'review') return status(409, { error: 'Only a count under review can be sent back for a recount.', code: 'NOT_REVIEW' });
    const ids = body.line_ids || []; for (const l of t.lines) if (ids.includes(l.id)) Object.assign(l, { previous_count: l.counted_qty, counted_qty: null, expected_qty: null, counted_at: null, counted_by_name: null, recount: true });
    Object.assign(t, { status: 'counting', submitted_at: null, submitted_by_name: null }); return { status: 'counting', recount: ids.length };
  });
  r('POST', '/api/stock-takes/:id/post', ({ params }) => {
    const t = byId(S.takes, params.id); if (!t) return status(404, { error: 'Count not found' });
    if (t.status !== 'review') return status(409, { error: 'Hand the count in for review before posting it.', code: 'NOT_REVIEW' });
    const at = nowIso();
    t.lines = t.lines.map((l) => {
      if (l.counted_qty === null) return l;
      const o = preview(l);
      if (o.variance !== 0) {
        const note = `Stock take ${t.ref}: counted ${Number(l.counted_qty)}, expected ${o.expected_final}`;
        if (l.item_kind === 'product') moveProduct(l.product_id, t.branch_id, o.variance, 'correction', note, at);
        else moveIngredient(l.ingredient_id, t.branch_id, o.variance, 'adjustment', note, at);
      }
      return { ...o, late_sales: 0, posted_delta: o.variance, posted_at: at };
    });
    Object.assign(t, { status: 'posted', posted_at: at, posted_by_name: D.me.name }); t.summary = summarise(t.lines);
    return { status: 'posted', summary: t.summary };
  });
  r('POST', '/api/stock-takes/:id/cancel', ({ params }) => {
    const t = byId(S.takes, params.id); if (!t || !['counting', 'review'].includes(t.status)) return status(409, { error: 'This count is already closed.', code: 'CLOSED' });
    Object.assign(t, { status: 'cancelled', cancelled_at: nowIso(), cancelled_by_name: D.me.name }); return { status: 'cancelled' };
  });

  // ── Wastage (routes/wastage.ts) ────────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/wastage', ({ q }) => {
    const to = q.to || today; const from = q.from || addDays(to, -6); const b = eff(q);
    if (from > to) return status(400, { error: 'The start is after the end.' });
    const rows = S.wastage.filter((e) => { const d = D.ymd(new Date(e.created_at)); return d >= from && d <= to && (!b || e.branch_id === b); })
      .sort((a, z) => z.created_at.localeCompare(a.created_at));
    return { from, to, entries: rows, summary: wastageSummary(rows), reasons: REASONS, can_void: true };
  });
  r('GET', '/api/wastage/items', ({ q }) => {
    const b = eff(q); if (!b) return status(400, { error: 'Choose the branch.' });
    return [
      ...D.products.filter((p) => p.status === 'active').sort((a, z) => a.name.localeCompare(z.name)).map((p) => ({ kind: 'product', id: p.id, name: p.name, unit: p.unit_label,
        by_piece: p.sold_by === 'piece', stocked: p.track_stock === true, held: p.track_stock ? (S.levels.get(`${p.id}|${b}`)?.quantity ?? 0) : null, cost: p.cost_price ?? null })),
      ...S.ingredients.filter((g) => g.status === 'active').sort((a, z) => a.name.localeCompare(z.name)).map((g) => ({ kind: 'ingredient', id: g.id, name: g.name, unit: g.unit,
        by_piece: false, stocked: true, held: S.ilevels.get(`${g.id}|${b}`)?.current_stock ?? 0, cost: g.unit_cost })),
    ];
  });
  r('POST', '/api/wastage', ({ body }) => {
    const b = body.branch_id || eff(); if (!b) return status(400, { error: 'Choose the branch.' });
    const reason = REASONS.find((x) => x.key === String(body.reason || '').toLowerCase())?.key; if (!reason) return status(400, { error: 'Choose why it was wasted.', code: 'REASON_REQUIRED' });
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
    if (reason === 'other' && !note) return status(400, { error: 'Say what happened (the reason is "Other").', code: 'NOTE_REQUIRED' });
    const items = Array.isArray(body.items) ? body.items : []; if (!items.length) return status(400, { error: 'Add the items wasted (1 to 100).' });
    const lines = [];
    for (const it of items) {
      const qty = Number(it.quantity); if (!(qty > 0)) return status(400, { error: 'Enter how much.' });
      if (it.kind === 'product') { const p = product(it.id); if (!p) return status(400, { error: 'An item is not in this business\'s catalogue.' });
        if (p.track_stock && qty > level(p.id, b).quantity + 0.004) return status(409, { error: `${p.name}: only ${level(p.id, b).quantity} at this branch.`, code: 'MORE_THAN_HELD' });
        lines.push({ kind: 'product', id: p.id, name: p.name, qty, cost: p.cost_price ?? null, moves: !!p.track_stock, batch_id: it.batch_id || null });
      } else { const g = ingredient(it.id); if (!g) return status(400, { error: 'An item is not in this business\'s catalogue.' });
        if (qty > ilevel(g.id, b).current_stock + 0.004) return status(409, { error: `${g.name}: only ${ilevel(g.id, b).current_stock} at this branch.`, code: 'MORE_THAN_HELD' });
        lines.push({ kind: 'ingredient', id: g.id, name: g.name, qty, cost: g.unit_cost, moves: true, batch_id: it.batch_id || null }); }
    }
    const ref = `WST-${String(S.wastage.reduce((m, e) => Math.max(m, Number(e.ref.slice(4))), 0) + 1).padStart(4, '0')}`; const at = nowIso();
    for (const l of lines) {
      const e = addWaste(b, ref, l.kind, l.id, l.name, l.qty, l.cost, reason, note || null, D.me.name, at, l.moves, l.batch_id);
      if (l.moves) { const text = `Wastage ${ref} — ${reason}${note ? `: ${note}` : ''}`;
        if (l.kind === 'product') moveProduct(l.id, b, -l.qty, 'write_off', text, at); else moveIngredient(l.id, b, -l.qty, 'wastage', text, at); }
      if (l.batch_id) { const bt = byId(S.batches, l.batch_id); if (bt) bt.written_off = r2((bt.written_off || 0) + l.qty); }
      void e;
    }
    return { __status: 201, json: { ref, entries: lines.length, value: r2(lines.reduce((s, l) => s + (l.cost == null ? 0 : l.qty * l.cost), 0)) } };
  });
  r('POST', '/api/wastage/:id/void', ({ params, body }) => {
    const why = String(body.reason || '').trim(); if (!why) return status(400, { error: 'Say why this entry is wrong.', code: 'REASON_REQUIRED' });
    const e = byId(S.wastage, params.id); if (!e) return status(404, { error: 'Entry not found.' });
    if (e.voided_at) return status(409, { error: 'That entry was already voided.', code: 'ALREADY_VOID' });
    Object.assign(e, { voided_at: nowIso(), voided_by_name: D.me.name, void_reason: why.slice(0, 300) });
    if (e.stock_moved) { const text = `Wastage ${e.ref} voided: ${why}`;
      if (e.item_kind === 'product') moveProduct(e.product_id, e.branch_id, Number(e.quantity), 'correction', text, e.voided_at); else moveIngredient(e.ingredient_id, e.branch_id, Number(e.quantity), 'adjustment', text, e.voided_at); }
    return { ok: true, stock_back: e.stock_moved };
  });

  // ── Batches and expiry (routes/batches.ts) ─────────────────────────────────────────────────────────────────────────
  r('GET', '/api/batches', ({ q }) => {
    const soonDays = Math.min(90, Math.max(0, Number(q.soon_days ?? 7) || 7)); const b = eff(q);
    const open = S.batches.filter((x) => !x.closed_at && (!b || x.branch_id === b));
    const groups = new Map(); for (const x of open) { const k = `${x.item_kind}:${x.product_id || x.ingredient_id}:${x.branch_id}`; (groups.get(k) || groups.set(k, []).get(k)).push(x); }
    const rows = []; const unbatched = [];
    for (const [, g] of groups) {
      const f = g[0]; const isP = f.item_kind === 'product'; const item = isP ? product(f.product_id) : ingredient(f.ingredient_id); if (!item) continue;
      const have = isP ? (S.levels.get(`${f.product_id}|${f.branch_id}`)?.quantity ?? 0) : (S.ilevels.get(`${f.ingredient_id}|${f.branch_id}`)?.current_stock ?? 0);
      const order = g.slice().sort((a, z) => (a.expiry_date || '9999-12-31').localeCompare(z.expiry_date || '9999-12-31') || a.received_at.localeCompare(z.received_at));
      let left = Math.max(0, have); const rem = new Map();
      for (let i = order.length - 1; i >= 0; i--) { const take = Math.min(left, order[i].quantity_received); rem.set(order[i].id, r3(take)); left = r3(left - take); }
      const unit = isP ? (item.unit_label ?? null) : item.unit; const cost = isP ? (item.cost_price ?? null) : item.unit_cost;
      for (const x of order) {
        const remaining = rem.get(x.id) || 0; if (q.all !== '1' && !(remaining > 0)) continue;
        const dl = x.expiry_date ? Math.round((Date.parse(`${x.expiry_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) : null;
        const st = dl === null ? 'none' : dl < 0 ? 'expired' : dl <= soonDays ? 'soon' : 'ok';
        rows.push({ id: x.id, branch_id: x.branch_id, branch_name: branchName(x.branch_id), kind: x.item_kind, item_id: x.product_id || x.ingredient_id, name: item.name, unit,
          batch_no: x.batch_no, expiry_date: x.expiry_date, received_at: x.received_at, quantity_received: x.quantity_received, remaining, status: st, days_left: dl,
          unit_cost: cost, value: cost === null ? null : r2(remaining * cost), source: x.source, source_ref: x.source_ref, created_by_name: x.created_by_name });
      }
      if (left > 0) unbatched.push({ kind: f.item_kind, item_id: f.product_id || f.ingredient_id, name: item.name, unit, branch_id: f.branch_id, quantity: left });
    }
    const rank = { expired: 0, soon: 1, ok: 2, none: 3 };
    rows.sort((x, y) => rank[x.status] - rank[y.status] || String(x.expiry_date ?? '9999').localeCompare(String(y.expiry_date ?? '9999')) || x.name.localeCompare(y.name));
    let expired = 0, soon = 0, ev = 0, sv = 0;
    for (const x of rows) { if (!(x.remaining > 0)) continue; const v = x.unit_cost === null ? 0 : x.remaining * x.unit_cost; if (x.status === 'expired') { expired++; ev += v; } else if (x.status === 'soon') { soon++; sv += v; } }
    return { today, soon_days: soonDays, batches: rows, unbatched, summary: { expired, soon, expiredValue: r2(ev), soonValue: r2(sv) }, can_write_off: true, can_close: true };
  });
  r('POST', '/api/batches', ({ body }) => {
    const b = body.branch_id || eff(); if (!b) return status(400, { error: 'Choose the branch.' });
    const qty = Number(body.quantity); if (!(qty > 0)) return status(400, { error: 'Enter how much is in this batch.' });
    if (!body.expiry_date && !String(body.batch_no || '').trim()) return status(400, { error: 'Give the expiry date or the batch number.' });
    if (body.kind === 'product' ? !product(body.id) : !ingredient(body.id)) return status(400, { error: 'That item is not in this business\'s catalogue.' });
    const x = addBatch(body.kind, body.id, b, qty, body.expiry_date || null, String(body.batch_no || '').trim() || null, 'manual', null, nowIso());
    return { __status: 201, json: { id: x.id } };
  });
  r('PATCH', '/api/batches/:id', ({ params, body }) => {
    const x = byId(S.batches, params.id); if (!x) return status(404, { error: 'Batch not found.' });
    if ('expiry_date' in body) x.expiry_date = body.expiry_date || null; if ('batch_no' in body) x.batch_no = String(body.batch_no || '').trim() || null; return { ok: true };
  });
  r('POST', '/api/batches/:id/close', ({ params }) => { const x = byId(S.batches, params.id); if (!x) return status(404, { error: 'Batch not found.' }); x.closed_at = nowIso(); x.closed_by_name = D.me.name; return { ok: true }; });

  // ── Helpers over S (closures) ──────────────────────────────────────────────────────────────────────────────────────
  function level(pid, bid) {
    const k = `${pid}|${bid}`; let l = S.levels.get(k);
    if (!l) { l = { key: k, id: `sl-${pid}-${bid}`, product_id: pid, branch_id: bid, quantity: 0, low_stock_threshold: 5, updated_at: nowIso(), qty_pieces: 0 }; Object.defineProperty(l, 'key', { enumerable: false, value: k }); S.levels.set(k, l); }
    return l;
  }
  function ilevel(iid, bid) {
    const k = `${iid}|${bid}`; let l = S.ilevels.get(k);
    if (!l) { l = { id: `isl-${iid}-${bid}`, business_id: D.BIZ, ingredient_id: iid, branch_id: bid, current_stock: 0, reorder_level: 0, updated_at: nowIso() }; Object.defineProperty(l, 'key', { enumerable: false, value: k }); S.ilevels.set(k, l); }
    return l;
  }
  function pMoves(k) { if (!S.pm.has(k)) S.pm.set(k, genProductMoves(D, S, k)); return S.pm.get(k); }
  function iMoves(k) { if (!S.im.has(k)) S.im.set(k, genIngredientMoves(D, S, k)); return S.im.get(k); }
  function pushMove(k, m) { const [pid, bid] = k.split('|'); pMoves(k).unshift({ id: `mv-${k}-${++S.seq}`, product_id: pid, branch_id: bid, created_by: null, created_at: m.created_at || nowIso(), reference_type: null, reference_id: null, ...m }); }
  function pushIMove(k, m) { const [iid, bid] = k.split('|'); iMoves(k).unshift({ id: `imv-${k}-${++S.seq}`, business_id: D.BIZ, ingredient_id: iid, branch_id: bid, created_by: D.me.id, users: { name: D.me.name }, created_at: m.created_at || nowIso(), ...m }); }
  function moveProduct(pid, bid, delta, type, note, at) {
    const l = level(pid, bid); pMoves(l.key); l.quantity = r2(Math.max(0, l.quantity + delta)); l.updated_at = at;
    pushMove(l.key, { movement_type: type, quantity_change: r2(delta), quantity_after: l.quantity, notes: note, created_at: at });
  }
  function moveIngredient(iid, bid, delta, type, note, at) {
    const l = ilevel(iid, bid); iMoves(l.key); l.current_stock = r2(Math.max(0, l.current_stock + delta)); l.updated_at = at;
    pushIMove(l.key, { movement_type: type, quantity_change: r2(delta), quantity_after: l.current_stock, notes: note, created_at: at });
  }
  function held(l) { return l.item_kind === 'product' ? (S.levels.get(`${l.product_id}|${S.takes.find((t) => t.lines.includes(l))?.branch_id}`)?.quantity ?? 0)
    : (S.ilevels.get(`${l.ingredient_id}|${S.takes.find((t) => t.lines.includes(l))?.branch_id}`)?.current_stock ?? 0); }
  function addBatch(kind, id, bid, qty, expiry, batchNo, source, ref, at) {
    const x = { id: 'bt-' + (S.batches.length + 1), branch_id: bid, item_kind: kind, product_id: kind === 'product' ? id : null, ingredient_id: kind === 'ingredient' ? id : null,
      batch_no: batchNo, expiry_date: expiry, quantity_received: r3(qty), received_at: at || nowIso(), source, source_ref: ref, created_by_name: D.me.name, closed_at: null };
    S.batches.push(x); return x;
  }
  function newPO(bid, sid, when, expected, notes, st, items, created) {
    const n = S.pos.length + 1; const id = 'po-' + n;
    const po = { id, business_id: D.BIZ, branch_id: bid, supplier_id: sid, po_number: `PO-${String(n).padStart(4, '0')}`, status: st, order_date: D.ymd(when),
      expected_date: expected, notes, total_amount: r2(items.reduce((s, [, q, c]) => s + q * c, 0)), created_by: D.me.id, created_at: created, updated_at: created, deleted_at: null,
      purchase_order_items: items.map(([iid, q, c], j) => ({ id: `${id}-i${j}`, purchase_order_id: id, ingredient_id: iid, quantity_ordered: q, unit_cost: c, quantity_received: 0 })) };
    S.pos.push(po); return po;
  }
  function receive(bid, poId, items, at, notes, by) {
    const n = S.grns.length + 1; const id = 'grn-' + n; const grn_number = `GRN-${String(n).padStart(4, '0')}`;
    const g = { id, business_id: D.BIZ, branch_id: bid, purchase_order_id: poId, grn_number, received_date: D.ymd(new Date(at)), notes, received_by: by, created_at: at,
      grn_items: items.map(([iid, q, c], j) => ({ id: `${id}-i${j}`, grn_id: id, ingredient_id: iid, quantity_received: q, unit_cost: c, notes: null })) };
    S.grns.push(g);
    for (const [iid, q, c, exp, bn] of items) {
      if (!(q > 0)) continue;
      if (c != null) ingredient(iid).unit_cost = c;
      moveIngredient(iid, bid, q, 'restock', `GRN ${grn_number}`, at);
      if (exp || bn) addBatch('ingredient', iid, bid, q, exp || null, bn || null, 'grn', grn_number, at);
    }
    if (poId) {
      const po = byId(S.pos, poId);
      for (const it of po.purchase_order_items) { const got = items.find((i) => i[0] === it.ingredient_id); if (got) it.quantity_received = r2(it.quantity_received + got[1]); }
      const full = po.purchase_order_items.every((i) => i.quantity_received >= i.quantity_ordered); const any = po.purchase_order_items.some((i) => i.quantity_received > 0);
      po.status = full ? 'received' : any ? 'partial' : 'ordered'; po.updated_at = at;
    }
    return g;
  }
  function newTransfer(f, t, notes, items, by, at) {
    const n = S.transfers.length + 1; const id = 'tr-' + n;
    const tr = { id, business_id: D.BIZ, from_branch_id: f, to_branch_id: t, transfer_number: `TRF-${String(n).padStart(4, '0')}`, status: 'pending', notes, created_by: by,
      created_at: at, updated_at: at, despatched_by: null, despatched_at: null, received_by: null, received_at: null, receipt_note: null, cancelled_by: null, cancelled_at: null, cancel_reason: null,
      stock_transfer_items: items.map((i, j) => ({ id: `${id}-i${j}`, transfer_id: id, product_id: i.product_id, quantity: i.quantity, quantity_received: null })) };
    S.transfers.push(tr); return tr;
  }
  function newRequest(from, to, pid, qty, note, st, who, at) {
    const x = { id: 'rq-' + (S.requests.length + 1), business_id: D.BIZ, from_branch_id: from, to_branch_id: to, product_id: pid, quantity: qty, sent_quantity: null, note, status: st,
      requested_by: who.id, requested_by_name: who.name, requested_at: at, decided_by: null, decided_by_name: null, decided_at: null, decline_reason: null, transfer_id: null };
    S.requests.push(x); return x;
  }
  function newBill(sid, bid, inv, billDate, due, amount, grnId, note, at, by) {
    const n = S.bills.length + 1;
    const b = { id: 'bill-' + n, business_id: D.BIZ, supplier_id: sid, branch_id: bid, ref: `BILL-${String(n).padStart(4, '0')}`, invoice_number: inv, bill_date: billDate, due_date: due,
      amount, status: 'open', grn_id: grnId, note, created_at: at, created_by_name: by, voided_at: null, voided_by_name: null, void_reason: null };
    S.bills.push(b); return b;
  }
  function newPayment(sid, billId, amount, method, ref, paidOn, at, by) {
    const p = { id: 'pay-' + (S.payments.length + 1), business_id: D.BIZ, supplier_id: sid, bill_id: billId, amount, method, reference: ref, paid_on: paidOn, note: null,
      created_at: at, created_by_name: by, voided_at: null, void_reason: null };
    S.payments.push(p); return p;
  }
  function newTake(bid, body, who, at) {
    const wantP = body.products !== false; const wantI = body.ingredients === true; const cats = body.category_ids || []; const icats = body.ingredient_categories || [];
    const lines = [];
    if (wantP) for (const p of D.products.filter((x) => x.status === 'active' && x.track_stock && (cats.length ? cats.includes(x.category_id) : S.levels.has(`${x.id}|${bid}`)))
      .sort((a, z) => a.categories.name.localeCompare(z.categories.name) || a.name.localeCompare(z.name)))
      lines.push({ item_kind: 'product', product_id: p.id, ingredient_id: null, name: p.name, unit: p.unit_label || null, category: p.categories.name, by_piece: false, unit_cost: p.cost_price ?? null });
    if (wantI) for (const g of S.ingredients.filter((x) => x.status === 'active' && (!icats.length || icats.includes(x.category))).sort((a, z) => String(a.category).localeCompare(String(z.category)) || a.name.localeCompare(z.name)))
      lines.push({ item_kind: 'ingredient', product_id: null, ingredient_id: g.id, name: g.name, unit: g.unit, category: g.category, by_piece: false, unit_cost: g.unit_cost });
    if (!lines.length) return null;
    const n = S.takes.length + 1; const id = 'st-' + n;
    const t = { id, business_id: D.BIZ, branch_id: bid, ref: `ST-${String(n).padStart(4, '0')}`, status: 'counting', freeze_sales: freezeOn(), scope: { products: wantP, ingredients: wantI, category_ids: cats, ingredient_categories: icats },
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 300) : null, started_at: at, started_by_name: who.name, submitted_at: null, submitted_by_name: null,
      posted_at: null, posted_by_name: null, cancelled_at: null, summary: null,
      lines: lines.map((l, j) => ({ id: `${id}-l${j}`, stock_take_id: id, ...l, counted_qty: null, expected_qty: null, counted_at: null, counted_by_name: null, previous_count: null, recount: false,
        late_sales: null, expected_final: null, variance: null, variance_value: null, posted_delta: null, posted_at: null })) };
    S.takes.push(t); return t;
  }
  function freezeOn() { return String((D.ext.settings || {}).stock_count_freeze ?? '').replace(/"/g, '') === 'true'; }
  function addWaste(bid, ref, kind, id, name, qty, cost, reason, note, by, at, moved, batchId) {
    const e = { id: 'wst-' + (S.wastage.length + 1), branch_id: bid, ref, item_kind: kind, product_id: kind === 'product' ? id : null, ingredient_id: kind === 'ingredient' ? id : null,
      name, quantity: qty, unit_cost: cost, value: cost == null ? 0 : r2(qty * cost), stock_moved: moved, reason, note, recorded_by_name: by, created_at: at,
      voided_at: null, voided_by_name: null, void_reason: null, batch_id: batchId || null };
    S.wastage.push(e); return e;
  }

  // ── The demo's history, built once through the same helpers the writes use ────────────────────────────────────────
  // For the finance area's inventory report (D.ext.stock.adjustments): the product moves that are not sales, as the
  // inventory_adjustments rows it reads (add / remove, positive quantity).
  Object.defineProperty(S, 'adjustments', { enumerable: false, get() {
    const out = [];
    for (const l of S.levels.values()) { const p = product(l.product_id); if (!p || !p.track_stock) continue;
      for (const m of pMoves(l.key)) if (m.movement_type !== 'sale' && m.quantity_change)
        out.push({ id: m.id, product_id: m.product_id, branch_id: m.branch_id, adjustment_type: m.quantity_change > 0 ? 'add' : 'remove', quantity: Math.abs(m.quantity_change), reason: m.notes, created_at: m.created_at }); }
    return out;
  } });
  seed(D, S, { newPO, receive, newTransfer, newRequest, newBill, newPayment, newTake, addWaste, addBatch, moveProduct, level, ilevel, day });
};

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const amountOf = (v) => { if (v == null) return null; const s = String(v).trim().replace(/,/g, ''); if (!/^\d+(\.\d+)?$/.test(s)) return null; const n = r2(Number(s)); return n > 0 ? n : null; };
const grnValue = (items) => r2(items.reduce((s, i) => s + Number(i.quantity_received || 0) * Number(i.unit_cost ?? 0), 0));
const REASONS = [{ key: 'expired', label: 'Expired' }, { key: 'spoiled', label: 'Spoiled / gone off' }, { key: 'damaged', label: 'Damaged / dropped' },
  { key: 'kitchen_mistake', label: 'Kitchen mistake' }, { key: 'returned', label: 'Returned by a customer' }, { key: 'staff_meal', label: 'Staff meal' }, { key: 'other', label: 'Other' }];

function billView(bill, payments, today) {
  const paid = r2(payments.filter((p) => p.bill_id === bill.id && !p.voided_at).reduce((s, p) => s + Number(p.amount), 0));
  if (bill.status === 'void') return { paid, due: 0, state: 'void', daysOverdue: 0 };
  const due = r2(Math.max(0, Number(bill.amount) - paid)); const late = Math.max(0, daysBetween(bill.due_date || bill.bill_date, today));
  if (due === 0) return { paid, due, state: 'paid', daysOverdue: 0 };
  if (late > 0) return { paid, due, state: 'overdue', daysOverdue: late };
  return { paid, due, state: paid > 0 ? 'part_paid' : 'open', daysOverdue: 0 };
}
function position(bills, payments, returns, today) {
  const live = payments.filter((p) => !p.voided_at); const open = bills.filter((b) => b.status !== 'void');
  const billed = r2(open.reduce((s, b) => s + Number(b.amount), 0)); const paid = r2(live.reduce((s, p) => s + Number(p.amount), 0));
  const credits = r2(returns.reduce((s, x) => s + Number(x.credit_amount), 0));
  const ageing = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0 }; let overdue = 0, dueSoon = 0, openBills = 0;
  for (const b of open) {
    const v = billView(b, live, today); if (v.due <= 0) continue; openBills++; const d = v.daysOverdue;
    if (d === 0) ageing.current += v.due; else if (d <= 30) ageing.d1_30 += v.due; else if (d <= 60) ageing.d31_60 += v.due; else if (d <= 90) ageing.d61_90 += v.due; else ageing.d90plus += v.due;
    if (d > 0) overdue += v.due; else if (daysBetween(today, b.due_date || b.bill_date) <= 7) dueSoon += v.due;
  }
  for (const k of Object.keys(ageing)) ageing[k] = r2(ageing[k]);
  return { billed, paid, credits, balance: r2(billed - paid - credits), overdue: r2(overdue), dueSoon: r2(dueSoon), ageing, openBills };
}
function statement(bills, payments, returns) {
  const rows = []; const ref = new Map(bills.map((b) => [b.id, b.ref]));
  for (const b of bills) if (b.status !== 'void') rows.push({ id: b.id, date: b.bill_date, at: b.created_at, kind: 'bill', ref: b.ref, detail: b.invoice_number ? `Invoice ${b.invoice_number}` : 'Bill', debit: r2(b.amount), credit: 0 });
  for (const p of payments) if (!p.voided_at) rows.push({ id: p.id, date: p.paid_on, at: p.created_at, kind: 'payment', ref: p.reference || p.method.toUpperCase(),
    detail: `Payment — ${p.method}${p.bill_id ? ` for ${ref.get(p.bill_id) ?? 'a bill'}` : ' (on account)'}`, debit: 0, credit: r2(p.amount) });
  for (const x of returns) rows.push({ id: x.id, date: x.return_date, at: x.created_at, kind: 'return', ref: x.ref, detail: 'Goods returned', debit: 0, credit: r2(x.credit_amount) });
  const order = { bill: 0, return: 1, payment: 2 };
  rows.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || String(a.at).localeCompare(String(b.at)));
  let bal = 0; return rows.map(({ at, ...x }) => { bal = r2(bal + x.debit - x.credit); return { ...x, balance: bal }; });
}
function wastageSummary(rows) {
  const live = rows.filter((x) => !x.voided_at); const reasons = new Map(); const items = new Map();
  for (const x of live) {
    const a = reasons.get(x.reason) || { value: 0, entries: 0 }; a.value += Number(x.value) || 0; a.entries++; reasons.set(x.reason, a);
    const k = `${x.item_kind}:${x.product_id || x.ingredient_id || x.name}`; const b = items.get(k) || { name: x.name, kind: x.item_kind, quantity: 0, value: 0, entries: 0 };
    b.quantity += Number(x.quantity) || 0; b.value += Number(x.value) || 0; b.entries++; items.set(k, b);
  }
  return { total: r2(live.reduce((s, x) => s + (Number(x.value) || 0), 0)), entries: live.length,
    byReason: [...reasons].map(([reason, a]) => ({ reason, label: REASONS.find((y) => y.key === reason)?.label ?? reason, value: r2(a.value), entries: a.entries })).sort((x, y) => y.value - x.value || y.entries - x.entries),
    byItem: [...items.values()].map((b) => ({ ...b, quantity: r3(b.quantity), value: r2(b.value) })).sort((x, y) => y.value - x.value || y.quantity - x.quantity).slice(0, 20) };
}
// A count line as it would post now: the expected figure (what was held when counted), the difference and its value.
function preview(l) {
  if (l.counted_qty === null || l.expected_qty === null) return l;
  const ef = r2(Number(l.expected_qty)); const v = r2(Number(l.counted_qty) - ef);
  return { ...l, late_sales: 0, expected_final: ef, variance: v, variance_value: l.unit_cost == null ? 0 : r2(v * Number(l.unit_cost)) };
}
function summarise(lines) {
  const s = { items: lines.length, counted: 0, notCounted: 0, withVariance: 0, shortValue: 0, overValue: 0, netValue: 0 };
  for (const l of lines) { if (l.counted_qty === null) { s.notCounted++; continue; } s.counted++; const v = Number(l.variance ?? 0); const val = Number(l.variance_value ?? 0);
    if (v !== 0) s.withVariance++; if (val < 0) s.shortValue += val; else s.overValue += val; }
  s.shortValue = r2(s.shortValue); s.overValue = r2(s.overValue); s.netValue = r2(s.shortValue + s.overValue); return s;
}

// ── The demo's stock: what each business holds ───────────────────────────────────────────────────────────────────────
// Product stock: [product id, [quantity, low-stock threshold] at branch 1, at branch 2]. A restaurant counts its bottled
// drinks; the rest of its menu is made to order (not stock-tracked).
const HOTEL_LEVELS = [['p18', [9, 24], [36, 24]], ['p20', [42, 24], [8, 12]]];
const SHOP_LEVELS = [
  ['sp1', [48, 24], [20, 12]], ['sp2', [9, 20], [14, 10]], ['sp3', [4, 5], [6, 3]], ['sp4', [22, 15], [11, 8]], ['sp5', [0, 8], [5, 4]],
  ['sp6', [14.5, 10], [6.2, 5]], ['sp7', [18, 10], [3.5, 5]], ['sp8', [35, 20], [18, 10]], ['sp9', [64, 30], [28, 15]], ['sp10', [41, 20], [17, 10]],
  ['sp11', [12, 20], [26, 10]], ['sp12', [19, 12], [9, 6]], ['sp13', [72, 36], [30, 24]], ['sp14', [54, 24], [22, 12]], ['sp15', [16, 10], [7, 5]],
  ['sp16', [28, 12], [10, 6]], ['sp17', [7, 10], [12, 5]],
];
// Ingredients: [id, name, category, unit, cost, [stock, reorder] at branch 1, at branch 2, packaging?].
const HOTEL_INGREDIENTS = [
  ['ing-goat', 'Goat meat', 'Meat & Poultry', 'kg', 650, [18.5, 10], [9, 6]], ['ing-beef', 'Beef', 'Meat & Poultry', 'kg', 600, [7.5, 10], [6, 5]],
  ['ing-chicken', 'Whole chicken', 'Meat & Poultry', 'pieces', 520, [14, 12], [9, 6]], ['ing-wings', 'Chicken wings', 'Meat & Poultry', 'kg', 480, [6, 8], [5, 4]],
  ['ing-tilapia', 'Tilapia (whole)', 'Meat & Poultry', 'pieces', 380, [11, 6], [6, 4]],
  ['ing-potato', 'Potatoes', 'Produce', 'kg', 70, [64, 40], [30, 20]], ['ing-tomato', 'Tomatoes', 'Produce', 'kg', 90, [12, 10], [7, 5]],
  ['ing-onion', 'Onions', 'Produce', 'kg', 80, [3.5, 8], [6, 4]], ['ing-dhania', 'Dhania (coriander)', 'Produce', 'bunches', 20, [0, 6], [4, 3]],
  ['ing-passion', 'Passion fruit', 'Produce', 'kg', 160, [7, 5], [4, 3]],
  ['ing-maize', 'Maize flour', 'Dry Goods', 'kg', 75, [46, 20], [22, 10]], ['ing-wheat', 'Wheat flour', 'Dry Goods', 'kg', 90, [30, 12], [14, 6]],
  ['ing-rice', 'Basmati rice', 'Dry Goods', 'kg', 180, [22, 15], [11, 8]], ['ing-sugar', 'Sugar', 'Dry Goods', 'kg', 160, [15, 10], [8, 5]],
  ['ing-oil', 'Cooking oil', 'Oils & Fats', 'litres', 330, [14, 20], [10, 8]], ['ing-masala', 'Pilau masala', 'Spices & Condiments', 'packets', 60, [18, 10], [9, 5]],
  ['ing-salt', 'Salt', 'Spices & Condiments', 'kg', 40, [9, 3], [4, 2]], ['ing-milk', 'Fresh milk', 'Dairy & Eggs', 'litres', 65, [12, 10], [6, 5]],
  ['ing-tea', 'Tea leaves', 'Beverages', 'kg', 450, [2.5, 1], [1.5, 1]], ['ing-charcoal', 'Charcoal', 'Other', 'bags', 1800, [4, 3], [2, 2]],
  ['ing-box', 'Takeaway boxes', 'Packaging', 'pieces', 18, [240, 150], [120, 80], true], ['ing-bag', 'Paper bags', 'Packaging', 'pieces', 6, [90, 200], [150, 100], true],
];
const SHOP_INGREDIENTS = [
  ['ing-bag-s', 'Carrier bags (small)', 'Packaging', 'pieces', 3, [850, 500], [400, 300], true], ['ing-bag-l', 'Carrier bags (large)', 'Packaging', 'pieces', 6, [260, 400], [300, 200], true],
  ['ing-tray', 'Butchery trays', 'Packaging', 'pieces', 8, [180, 100], [60, 50], true], ['ing-cling', 'Cling film (roll)', 'Packaging', 'pieces', 650, [3, 2], [1, 1], true],
  ['ing-roll', 'Receipt rolls (80mm)', 'Other', 'pieces', 45, [14, 20], [12, 10]], ['ing-label', 'Price labels (roll)', 'Other', 'pieces', 120, [6, 4], [3, 2]],
  ['ing-detergent', 'Floor detergent', 'Cleaning & Hygiene', 'litres', 180, [8, 5], [4, 3]], ['ing-gloves', 'Disposable gloves (box)', 'Cleaning & Hygiene', 'packets', 450, [2, 3], [2, 1]],
];
// Ingredients a hotel dish uses (what its sales take off stock): product → [[ingredient, quantity]].
const RECIPES = { p1: [['ing-goat', 1.1]], p2: [['ing-goat', 0.55]], p3: [['ing-wings', 0.35]], p4: [['ing-chicken', 0.25]], p5: [['ing-chicken', 0.5]], p6: [['ing-goat', 0.6]],
  p8: [['ing-beef', 0.15]], p9: [['ing-tilapia', 1]], p10: [['ing-rice', 0.2], ['ing-masala', 0.05]], p12: [['ing-beef', 0.18]], p13: [['ing-potato', 0.35], ['ing-oil', 0.05]],
  p14: [['ing-tomato', 0.15], ['ing-onion', 0.08], ['ing-dhania', 0.1]], p15: [['ing-maize', 0.25]], p16: [['ing-wheat', 0.12]], p17: [['ing-passion', 0.15], ['ing-sugar', 0.02]],
  p19: [['ing-milk', 0.15], ['ing-tea', 0.005], ['ing-sugar', 0.02]] };

function build(D) {
  const hotel = D.biz === 'hotels';
  const S = { tick: 0, seq: 0, levels: new Map(), ilevels: new Map(), pm: new Map(), im: new Map(), ingredients: [], pos: [], grns: [], transfers: [], requests: [],
    bills: [], payments: [], returns: [], takes: [], wastage: [], batches: [] };
  const created = D.iso(D.at(400, 9, 0)); const upd = (ago) => D.iso(D.at(ago, 8 + (ago % 5), 10 + (ago * 7) % 40));
  const put = (map, k, row) => { Object.defineProperty(row, 'key', { enumerable: false, value: k }); map.set(k, row); };
  for (const [pid, ...per] of hotel ? HOTEL_LEVELS : SHOP_LEVELS) per.forEach(([q, t], i) => { const bid = D.branches[i].id;
    put(S.levels, `${pid}|${bid}`, { id: `sl-${pid}-${bid}`, product_id: pid, branch_id: bid, quantity: q, low_stock_threshold: t, updated_at: upd(i), qty_pieces: 0 }); });
  // A restaurant's dishes are made to order (not tracked): their stock rows carry no figure that counts as low (a dish
  // never shows on the Overview's "Low stock" list).
  if (hotel) for (const p of D.products.filter((x) => !x.track_stock)) for (const b of D.branches)
    put(S.levels, `${p.id}|${b.id}`, { id: `sl-${p.id}-${b.id}`, product_id: p.id, branch_id: b.id, quantity: 1000, low_stock_threshold: 0, updated_at: created, qty_pieces: 0 });
  for (const [id, name, category, unit, cost, ...rest] of hotel ? HOTEL_INGREDIENTS : SHOP_INGREDIENTS) {
    const pack = rest[2] === true;
    S.ingredients.push({ id, business_id: D.BIZ, name, category, unit, unit_cost: cost, status: 'active', notes: null, created_at: created, updated_at: created, is_packaging: pack });
    [rest[0], rest[1]].forEach(([q, t], i) => { const bid = D.branches[i].id;
      put(S.ilevels, `${id}|${bid}`, { id: `isl-${id}-${bid}`, business_id: D.BIZ, ingredient_id: id, branch_id: bid, current_stock: q, reorder_level: t, updated_at: upd(i + 1) }); });
  }
  // Suppliers: the profile's, with their people and places, and the ones this demo's orders need.
  const more = hotel
    ? [['Wakulima Market Traders', 'Vegetables and fruit', 'Mama Njoki', 'Wakulima Market, Nairobi'], ['Unga Ltd', 'Maize and wheat flour', 'Peter Mwangi', 'Industrial Area, Nairobi'],
      ['Nairobi Packaging Ltd', 'Takeaway boxes and paper bags', 'Asha Ali', 'Likoni Road, Nairobi']]
    : [['Nairobi Packaging Ltd', 'Carrier bags, trays and cling film', 'Asha Ali', 'Likoni Road, Nairobi'], ['Office & POS Supplies', 'Receipt rolls and price labels', 'James Otieno', 'Kimathi Street, Nairobi'],
      ['Usafi Cleaning Supplies', 'Detergent and gloves', 'Grace Achieng', 'Kasarani, Nairobi']];
  const people = hotel ? ['Brian Kiptoo', 'Mama Fua', 'Daniel Ouma', 'Faith Wanjiku'] : ['Lucy Njoroge', 'Peter Mwangi', 'Samuel Kibet', 'Daniel Ouma'];
  const towns = hotel ? ['Thika Road, Nairobi', 'Kawangware, Nairobi', 'Industrial Area, Nairobi', 'Embakasi, Nairobi'] : ['Ruiru', 'Industrial Area, Nairobi', 'Mumias', 'Industrial Area, Nairobi'];
  D.suppliers.forEach((s, i) => Object.assign(s, { contact_name: people[i] || null, address: towns[i] || null, email: null, updated_at: s.created_at }));
  more.forEach(([name, notes, contact, address]) => D.suppliers.push({ id: 'su' + (D.suppliers.length + 1), business_id: D.BIZ, name, contact_name: contact,
    phone: `0700 30${D.suppliers.length} 00${D.suppliers.length}`, email: null, address, notes, status: 'active', created_at: created, updated_at: created }));
  return S;
}

// What happened to a product at a branch over the last week, newest first, ending at what it holds now: its sales (one
// line per order), and the deliveries that kept it stocked.
function genProductMoves(D, S, k) {
  const [pid, bid] = k.split('|'); const l = S.levels.get(k); const p = D.products.find((x) => x.id === pid);
  if (!l || !p || !p.track_stock) return [];
  const since = D.at(6, 0, 0); const ev = [];
  for (const o of D.orders) if (o.branch_id === bid && o.status === 'completed' && new Date(o.created_at) >= since) {
    const it = o.items.find((x) => x.product_id === pid); if (it) ev.push({ t: o.created_at, change: -it.quantity, type: 'sale', note: `Order ${o.order_number}`, ref: o.id });
  }
  const sup = supplierFor(D, pid);
  for (let d = 0; d <= 6; d++) ev.push({ t: D.iso(D.at(d, 8, 20)), restock: true, note: `${sup} delivery` });
  return walk(ev, l.quantity, l.low_stock_threshold, p.sold_by === 'weight').map((m, i) => ({ id: `mv-${k}-${i}`, product_id: pid, branch_id: bid, movement_type: m.type,
    quantity_change: m.change, quantity_after: m.after, notes: m.note, created_by: null, created_at: m.t, reference_type: m.ref ? 'order' : null, reference_id: m.ref || null }));
}
function genIngredientMoves(D, S, k) {
  const [iid, bid] = k.split('|'); const l = S.ilevels.get(k); if (!l) return [];
  const ev = []; const since = D.at(3, 0, 0);
  if (D.biz === 'hotels') {
    for (const o of D.orders) if (o.branch_id === bid && o.status === 'completed' && new Date(o.created_at) >= since)
      for (const it of o.items) for (const [g, q] of RECIPES[it.product_id] || []) if (g === iid) ev.push({ t: o.created_at, change: -r3(q * it.quantity), type: 'sale', note: null });
  } else {
    for (let d = 0; d <= 13; d++) ev.push({ t: D.iso(D.at(d, 19, 30)), change: -r3(Math.max(1, l.reorder_level / 6)), type: 'adjustment', note: 'Used at the counter' });
  }
  for (const g of S.grns) if (g.branch_id === bid) for (const it of g.grn_items) if (it.ingredient_id === iid) ev.push({ t: g.created_at, change: it.quantity_received, type: 'restock', note: `GRN ${g.grn_number}`, fixed: true });
  for (let d = 0; d <= 13; d++) ev.push({ t: D.iso(D.at(d, 8, 5)), restock: true, note: 'Market delivery' });
  const who = D.users.find((u) => u.branch_id === bid && u.role_name === 'Manager');
  return walk(ev, l.current_stock, l.reorder_level || 1, true).map((m, i) => ({ id: `imv-${k}-${i}`, business_id: D.BIZ, ingredient_id: iid, branch_id: bid, movement_type: m.type,
    quantity_change: m.change, quantity_after: m.after, notes: m.note, created_by: m.type === 'sale' ? null : who?.id ?? null, users: m.type === 'sale' ? null : who ? { name: who.name } : null, created_at: m.t }));
}
// Back from what is held now: each sale going back in time adds to what was there; when that climbs well past the reorder
// level, the morning before had a delivery (so a level never goes below zero). Fixed deliveries (GRNs) always count.
function walk(ev, now, thr, decimals) {
  ev.sort((a, z) => z.t.localeCompare(a.t)); let lvl = now; const out = [];
  const nice = (x) => (decimals ? Math.max(1, Math.round(x)) : Math.max(6, Math.round(x / 6) * 6));
  for (const e of ev) {
    if (e.restock) { if (lvl > thr * 2.6) { const R = Math.min(nice(lvl - thr * 0.6), Math.floor(lvl * 100) / 100); if (R > 0) { out.push({ ...e, type: 'restock', change: R, after: r3(lvl) }); lvl = r3(lvl - R); } } continue; }
    if (e.fixed && e.change > lvl) continue;   // a delivery larger than what is held now came before a count; leave it out
    out.push({ ...e, after: r3(lvl) }); lvl = r3(lvl - e.change);
  }
  return out;
}
function supplierFor(D, pid) {
  if (D.biz === 'hotels') return 'Coca-Cola Beverages';
  const p = D.products.find((x) => x.id === pid); const c = p.category_id;
  return c === 'c1' ? 'Brookside Dairy' : pid === 'sp9' ? 'Unga Ltd' : pid === 'sp11' ? 'Mumias Sugar' : pid === 'sp12' || pid === 'sp17' ? 'Bidco Africa' : c === 'c2' ? 'Bakery' : 'Wholesaler';
}

// History: purchase orders and deliveries, bills and payments, transfers, requests, counts, wastage and batches.
function seed(D, S, h) {
  const hotel = D.biz === 'hotels'; const sup = (name) => D.suppliers.find((s) => s.name === name).id;
  const at = (ago, hh, mm) => D.iso(D.at(ago, hh, mm)); const cost = (iid) => S.ingredients.find((i) => i.id === iid).unit_cost;
  const L = (...xs) => xs.map(([iid, q]) => [iid, q, cost(iid)]);
  // Purchase orders: [days ago, supplier, items, outcome ('received' | 'partial' | 'ordered' | 'draft'), branch, expected in days].
  const POS = hotel ? [
    [28, 'Mama Fua Butchery', L(['ing-goat', 30], ['ing-beef', 15]), 'received', 0], [26, 'Wakulima Market Traders', L(['ing-potato', 50], ['ing-tomato', 20], ['ing-onion', 15]), 'received', 0],
    [21, 'Kenchic Ltd', L(['ing-chicken', 30], ['ing-wings', 20]), 'received', 0], [19, 'Bidco Africa', L(['ing-oil', 20]), 'received', 0],
    [14, 'Mama Fua Butchery', L(['ing-goat', 30], ['ing-beef', 15]), 'received', 0], [12, 'Nairobi Packaging Ltd', L(['ing-box', 500], ['ing-bag', 500]), 'received', 0],
    [9, 'Kenchic Ltd', L(['ing-chicken', 20], ['ing-wings', 12]), 'received', 1], [7, 'Unga Ltd', L(['ing-maize', 50], ['ing-wheat', 25], ['ing-rice', 25]), 'received', 0],
    [5, 'Wakulima Market Traders', L(['ing-potato', 50], ['ing-tomato', 20], ['ing-onion', 15]), 'partial', 0], [2, 'Mama Fua Butchery', L(['ing-goat', 25], ['ing-beef', 15]), 'ordered', 0, 1],
    [1, 'Kenchic Ltd', L(['ing-chicken', 20], ['ing-wings', 10]), 'ordered', 1, 0], [0, 'Bidco Africa', L(['ing-oil', 20]), 'draft', 0, 3],
  ] : [
    [30, 'Nairobi Packaging Ltd', L(['ing-bag-s', 2000], ['ing-bag-l', 1000]), 'received', 0], [25, 'Office & POS Supplies', L(['ing-roll', 50], ['ing-label', 10]), 'received', 0],
    [20, 'Usafi Cleaning Supplies', L(['ing-detergent', 20], ['ing-gloves', 6]), 'received', 0], [16, 'Nairobi Packaging Ltd', L(['ing-tray', 500], ['ing-cling', 6]), 'received', 0],
    [11, 'Nairobi Packaging Ltd', L(['ing-bag-s', 1500], ['ing-bag-l', 600]), 'received', 1], [8, 'Office & POS Supplies', L(['ing-roll', 40]), 'received', 0],
    [4, 'Nairobi Packaging Ltd', L(['ing-bag-s', 2000], ['ing-tray', 300], ['ing-bag-l', 800]), 'partial', 0], [2, 'Office & POS Supplies', L(['ing-roll', 40], ['ing-label', 10]), 'ordered', 0, 1],
    [1, 'Usafi Cleaning Supplies', L(['ing-gloves', 6], ['ing-detergent', 10]), 'ordered', 1, 2], [0, 'Nairobi Packaging Ltd', L(['ing-cling', 6]), 'draft', 0, 4],
  ];
  const manager = (bi) => D.users.find((u) => u.branch_id === D.branches[bi].id && u.role_name === 'Manager');
  // Deliveries are booked straight into stock at the time; the levels above are what is held now, so the history is laid
  // in without moving today's figures (the movements walk back from them).
  const keep = new Map([...S.ilevels].map(([k, l]) => [k, l.current_stock]));
  for (const [ago, sname, items, outcome, bi, expIn] of POS) {
    const bid = D.branches[bi].id; const when = D.at(ago, 9, 15);
    const po = h.newPO(bid, sup(sname), when, outcome === 'draft' && expIn == null ? null : D.ymd(D.at(ago - (expIn ?? 2), 12, 0)), null, outcome === 'draft' ? 'draft' : 'ordered', items, D.iso(when));
    if (outcome === 'received' || outcome === 'partial') {
      const got = outcome === 'received' ? items : items.slice(0, -1);
      h.receive(bid, po.id, got.map(([i, q, c]) => [i, q, c]), at(ago - 2 >= 0 ? ago - 2 : 0, 11, 40), outcome === 'partial' ? 'The rest comes on the next delivery' : null, manager(bi)?.id || D.me.id);
    }
  }
  for (const [k, q] of keep) S.ilevels.get(k).current_stock = q;
  S.im.clear();

  // Supplier bills and payments: delivered orders billed on their invoice terms; the older ones paid.
  const B = (grnNo, inv, terms, paidPart, method) => {
    const g = S.grns.find((x) => x.grn_number === grnNo); const po = S.pos.find((x) => x.id === g.purchase_order_id);
    const amount = grnValue(g.grn_items); const b = h.newBill(po.supplier_id, g.branch_id, inv, g.received_date, addDays(g.received_date, terms), amount, g.id, null, g.created_at, manager(0)?.name || D.me.name);
    if (paidPart) h.newPayment(po.supplier_id, b.id, r2(amount * paidPart), method, method === 'mpesa' ? 'SK' + inv.replace(/\D/g, '') + 'QX' : method === 'bank' ? 'EFT ' + inv.replace(/\D/g, '') : null,
      addDays(g.received_date, Math.min(terms, 10)), D.iso(new Date(Date.parse(g.created_at) + 86400000 * Math.min(terms, 10))), D.business.owner_name);
  };
  const free = (sname, ago, inv, amount, terms, paidPart, method) => { const s = sup(sname); const date = D.ymd(D.at(ago, 12, 0));
    const b = h.newBill(s, D.branches[0].id, inv, date, addDays(date, terms), amount, null, null, at(ago, 15, 0), D.business.owner_name);
    if (paidPart) h.newPayment(s, b.id, r2(amount * paidPart), method, method === 'mpesa' ? `SL${inv.replace(/\D/g, '')}RT` : null, addDays(date, Math.min(terms, 7)), at(Math.max(0, ago - 7), 10, 0), D.business.owner_name); };
  if (hotel) {
    B('GRN-0001', 'MF-1182', 7, 1, 'mpesa'); B('GRN-0002', 'WMT-3301', 7, 1, 'cash'); B('GRN-0003', 'KC-55120', 14, 1, 'bank'); B('GRN-0004', 'BA-90311', 30, 0.5, 'bank');
    B('GRN-0005', 'MF-1219', 7, 0, null); B('GRN-0006', 'NPL-772', 14, 1, 'mpesa'); B('GRN-0007', 'KC-55407', 14, 0, null);
    free('Coca-Cola Beverages', 10, 'CCBA-448120', 28800, 30, 0, null); free('Coca-Cola Beverages', 24, 'CCBA-447365', 25200, 30, 1, 'bank');
  } else {
    B('GRN-0001', 'NPL-640', 14, 1, 'mpesa'); B('GRN-0002', 'OTS-1093', 7, 1, 'cash'); B('GRN-0003', 'UCS-218', 14, 1, 'mpesa'); B('GRN-0004', 'NPL-701', 14, 0, null);
    free('Brookside Dairy', 21, 'BDL-88201', 46800, 7, 1, 'mpesa'); free('Brookside Dairy', 14, 'BDL-88655', 49250, 7, 1, 'mpesa'); free('Brookside Dairy', 7, 'BDL-89102', 47600, 7, 0, null);
    free('Unga Ltd', 12, 'UL-204417', 63200, 14, 0, null); free('Mumias Sugar', 20, 'MSC-66310', 27600, 14, 0.5, 'bank'); free('Bidco Africa', 5, 'BA-91877', 34800, 30, 0, null);
  }

  // Transfers between the two branches (bottled drinks for the restaurant; shelf goods for the shop).
  const [b1, b2] = D.branches.map((b) => b.id);
  const TR = hotel
    ? [[20, b1, b2, [['p18', 48]], 'received'], [13, b1, b2, [['p20', 24], ['p18', 24]], 'received'], [6, b2, b1, [['p20', 24]], 'received'], [1, b2, b1, [['p18', 24]], 'in_transit']]
    : [[22, b1, b2, [['sp9', 20], ['sp11', 10]], 'received'], [15, b2, b1, [['sp13', 24]], 'received'], [9, b1, b2, [['sp2', 12], ['sp4', 10]], 'received'],
      [4, b1, b2, [['sp10', 10]], 'cancelled'], [1, b2, b1, [['sp11', 10], ['sp14', 12]], 'in_transit'], [0, b1, b2, [['sp9', 10], ['sp16', 6]], 'pending']];
  for (const [ago, f, t, items, st] of TR) {
    const fi = D.branches.findIndex((b) => b.id === f); const ti = 1 - fi;
    const tr = h.newTransfer(f, t, ago === 9 && !hotel ? 'Githurai ran short before the weekend' : null, items.map(([product_id, quantity]) => ({ product_id, quantity })), manager(fi)?.id, at(ago, 10, 5));
    if (st !== 'pending') Object.assign(tr, { status: st, despatched_by: manager(fi)?.id, despatched_at: at(ago, 10, 30) });
    if (st === 'received') { Object.assign(tr, { received_by: manager(ti)?.id, received_at: at(ago, 15, 10) }); tr.stock_transfer_items.forEach((i) => { i.quantity_received = i.quantity; }); }
    if (st === 'cancelled') Object.assign(tr, { status: 'cancelled', despatched_by: null, despatched_at: null, cancelled_by: manager(fi)?.id, cancelled_at: at(ago, 11, 0), cancel_reason: 'Githurai got a delivery from the wholesaler' });
    tr.updated_at = tr.received_at || tr.despatched_at || tr.cancelled_at || tr.created_at;
  }
  // Requests between branches: the other branch asks this one for an item (waiting), and earlier answered ones.
  const m1 = manager(0), m2 = manager(1);
  const RQ = hotel
    ? [[b1, b2, 'p20', 12, 'Weekend rush — our cooler is nearly empty', 'requested', m2, 0], [b2, b1, 'p20', 24, null, 'accepted', m1, 6], [b1, b2, 'p20', 12, null, 'declined', m2, 9]]
    : [[b1, b2, 'sp4', 10, 'Our bakery delivery is late', 'requested', m2, 0], [b2, b1, 'sp11', 10, null, 'accepted', m1, 1], [b1, b2, 'sp6', 5, 'For a hotel order', 'declined', m2, 8]];
  for (const [from, to, pid, qty, note, st, who, ago] of RQ) {
    const x = h.newRequest(from, to, pid, qty, note, 'requested', { id: who.id, name: who.name }, at(ago, 9, 40));
    if (st !== 'requested') { const dec = from === b1 ? m1 : m2; Object.assign(x, { status: st, decided_by: dec.id, decided_by_name: dec.name, decided_at: at(ago, 10, 0) });
      if (st === 'accepted') { x.sent_quantity = qty; const tr = S.transfers.find((t) => t.from_branch_id === from && t.stock_transfer_items.some((i) => i.product_id === pid) && t.created_at.slice(0, 10) === x.requested_at.slice(0, 10)); x.transfer_id = tr ? tr.id : null; }
      if (st === 'declined') x.decline_reason = hotel ? 'We need ours for a function on Saturday' : 'Our own butchery is short this week'; }
  }

  // Stock counts: three posted counts (with what they found) at the main branch, one at the second.
  const pastTake = (ago, bi, products, ingredients, note, off) => {
    const bid = D.branches[bi].id; const who = manager(bi);
    const t = h.newTake(bid, { products, ingredients, note }, { id: who.id, name: who.name }, at(ago, 7, 30));
    t.lines.forEach((l, j) => {
      const exp = l.item_kind === 'product' ? (S.levels.get(`${l.product_id}|${bid}`)?.quantity ?? 0) : (S.ilevels.get(`${l.ingredient_id}|${bid}`)?.current_stock ?? 0);
      const v = off[j % off.length]; const counted = r2(Math.max(0, exp + v));
      Object.assign(l, { counted_qty: counted, expected_qty: exp, counted_at: at(ago, 8, 10 + j), counted_by_name: who.name, late_sales: 0, expected_final: exp,
        variance: r2(counted - exp), variance_value: l.unit_cost == null ? 0 : r2((counted - exp) * l.unit_cost), posted_delta: r2(counted - exp), posted_at: at(ago, 12, 0) });
    });
    Object.assign(t, { status: 'posted', submitted_at: at(ago, 10, 0), submitted_by_name: who.name, posted_at: at(ago, 12, 0), posted_by_name: D.business.owner_name });
    t.summary = summarise(t.lines);
  };
  if (hotel) { pastTake(28, 0, true, true, 'Month-end count', [0, -1, 0, 0, -0.5, 0, 0]); pastTake(14, 0, false, true, 'Meat and produce', [0, 0, -0.5, 0, 1, 0]); pastTake(10, 1, true, true, null, [0, 0, -1, 0]); pastTake(7, 0, true, false, 'Bar fridge', [-2, 0]); }
  else { pastTake(30, 0, true, false, 'Month-end count', [0, -1, 0, 0, 2, 0, 0, -1]); pastTake(16, 1, true, false, null, [0, 0, -2, 0, 0]); pastTake(9, 0, true, false, 'Dairy and bakery after the fridge fault', [0, -3, 0, -1, 0]); }
  if (D.scenario.stock === 'count-review') {
    const who = manager(0); const t = h.newTake(b1, { products: !hotel, ingredients: hotel, ingredient_categories: hotel ? ['Meat & Poultry', 'Produce'] : [], note: 'Weekly count' }, { id: who.id, name: who.name }, at(0, 7, 40));
    const off = hotel ? [-0.5, 0, 0, -1, 0, 2, -1.5, 0, 0, 0] : [0, -2, 0, 0, 1, 0, 0, -0.4, 0, 0, -3, 0, 0, 0, 0, -1, 0];
    t.lines.forEach((l, j) => { const exp = l.item_kind === 'product' ? (S.levels.get(`${l.product_id}|${b1}`)?.quantity ?? 0) : (S.ilevels.get(`${l.ingredient_id}|${b1}`)?.current_stock ?? 0);
      Object.assign(l, { counted_qty: r2(Math.max(0, exp + off[j % off.length])), expected_qty: exp, counted_at: at(0, 8, 5 + j), counted_by_name: who.name }); });
    Object.assign(t, { status: 'review', submitted_at: at(0, 9, 30), submitted_by_name: who.name });
  }

  // Wastage over the last three weeks.
  const W = hotel ? [
    [0, 0, 'ingredient', 'ing-tomato', 2, 'spoiled', 'Soft and bruised from Saturday’s delivery', 'Halima'], [0, 0, 'product', 'p13', 2, 'kitchen_mistake', 'Burnt in the fryer', 'Halima'],
    [1, 0, 'ingredient', 'ing-milk', 3, 'expired', null, 'Achieng'], [1, 0, 'product', 'p11', 1, 'returned', 'Customer said it was too spicy', 'Wanjiru'],
    [2, 1, 'product', 'p18', 2, 'damaged', 'Two bottles dropped in the store', 'Mutua'], [3, 0, 'product', 'p15', 4, 'staff_meal', 'Lunch for the kitchen team', 'Halima'],
    [4, 0, 'ingredient', 'ing-wings', 1.2, 'spoiled', 'Freezer door left open overnight', 'Achieng'], [5, 1, 'ingredient', 'ing-potato', 4, 'spoiled', null, 'Mutua'],
    [6, 0, 'product', 'p3', 1, 'kitchen_mistake', 'Order cooked twice', 'Halima'], [9, 0, 'ingredient', 'ing-dhania', 3, 'spoiled', null, 'Halima'], [12, 0, 'product', 'p20', 3, 'damaged', null, 'Kamau'],
    [16, 1, 'ingredient', 'ing-milk', 2, 'expired', null, 'Mutua'],
  ] : [
    [0, 0, 'product', 'sp2', 4, 'expired', 'Past the date on the shelf', 'Omondi'], [0, 0, 'product', 'sp7', 1.5, 'spoiled', 'Soft tomatoes from the bottom of the crate', 'Omondi'],
    [1, 0, 'product', 'sp3', 1, 'damaged', 'Tray dropped while packing the shelf', 'Kevin'], [2, 1, 'product', 'sp4', 6, 'expired', null, 'Wafula'],
    [3, 0, 'product', 'sp16', 2, 'damaged', 'Packets torn', 'Mercy'], [4, 0, 'product', 'sp1', 6, 'expired', null, 'Omondi'], [5, 1, 'product', 'sp8', 5, 'spoiled', null, 'Wafula'],
    [6, 0, 'product', 'sp6', 0.8, 'other', 'Trimmings from cutting the beef', 'Omondi'], [9, 0, 'product', 'sp13', 3, 'damaged', 'Bottles burst in the heat', 'Kevin'],
    [13, 0, 'product', 'sp15', 2, 'returned', 'Customer returned: seal broken', 'Mercy'], [17, 1, 'product', 'sp5', 4, 'expired', null, 'Wafula'],
  ];
  let ref = 0;
  W.slice().reverse().forEach(([ago, bi, kind, id, qty, reason, note, by], j) => {
    const item = kind === 'product' ? D.products.find((p) => p.id === id) : S.ingredients.find((g) => g.id === id);
    const c = kind === 'product' ? item.cost_price : item.unit_cost; const moved = kind === 'ingredient' || !!item.track_stock;
    h.addWaste(D.branches[bi].id, `WST-${String(++ref).padStart(4, '0')}`, kind, id, item.name, qty, c, reason, note, by, at(ago, 9 + (j % 8), 5 + j * 3), moved, null);
  });
  if (!hotel) { const v = S.wastage.find((e) => e.name === 'Crisps 100g'); Object.assign(v, { voided_at: at(2, 18, 0), voided_by_name: D.business.owner_name, void_reason: 'The packets were sold after all' }); }

  // Batches with expiry dates (what is left in each follows the stock level, oldest expiry first).
  const BT = hotel ? [
    ['ingredient', 'ing-milk', 0, 10, -1, 'BD-2219', 4], ['ingredient', 'ing-milk', 0, 6, 1, 'BD-2231', 1], ['ingredient', 'ing-milk', 0, 4, 3, 'BD-2245', 0], ['ingredient', 'ing-wings', 0, 6, 2, null, 1],
    ['ingredient', 'ing-chicken', 0, 20, 4, 'KC-7781', 2], ['ingredient', 'ing-tomato', 0, 20, 2, null, 3], ['ingredient', 'ing-goat', 0, 25, 3, null, 2],
    ['product', 'p18', 0, 24, 120, 'CC-04A', 6], ['product', 'p20', 0, 48, 200, 'DS-11', 8], ['ingredient', 'ing-milk', 1, 6, -1, 'BD-2210', 4],
  ] : [
    ['product', 'sp2', 0, 12, -1, 'BD-55120', 4], ['product', 'sp2', 0, 6, 4, 'BD-55187', 0], ['product', 'sp1', 0, 24, 2, 'BD-55190', 1], ['product', 'sp1', 0, 30, 6, 'BD-55204', 0],
    ['product', 'sp4', 0, 24, 1, null, 1], ['product', 'sp3', 0, 5, 12, 'KE-301', 3], ['product', 'sp6', 0, 10, 3, null, 1], ['product', 'sp15', 0, 18, 45, 'MJ-889', 9],
    ['product', 'sp16', 0, 30, 120, 'CR-22', 12], ['product', 'sp14', 0, 60, 300, 'KW-7', 7], ['product', 'sp5', 1, 6, 0, null, 1], ['product', 'sp2', 1, 14, 2, 'BD-55166', 2],
  ];
  const meNow = D.me; // batches recorded by the people who received them
  for (const [kind, id, bi, qty, expIn, bn, recvAgo] of BT) {
    const x = h.addBatch(kind, id, D.branches[bi].id, qty, D.ymd(D.at(-expIn, 12, 0)), bn, kind === 'product' ? 'restock' : 'grn', kind === 'product' ? `${supplierFor(D, id)} delivery` : null, at(recvAgo, 8, 30));
    x.created_by_name = manager(bi)?.name || meNow.name;
  }
}
