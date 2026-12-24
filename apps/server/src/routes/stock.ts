/**
 * /api/stock
 *
 * Covers: Ingredients, Suppliers, Purchase Orders (PO),
 *         Goods Received Notes (GRN), Stock Transfers.
 *
 * Key design: POs and GRNs operate on INGREDIENTS (raw supplies like maize
 * flour, cooking oil, kales) — NOT on menu products (like "Ugali Nyama").
 * Stock Transfers still operate on products (for minimart / retail branches).
 *
 * Recipes table exists in DB (Option B foundation) but not wired to routes yet.
 */

import { stripCostsUnlessAllowed } from '../lib/costAccess';   // A490
import { Router, type Response } from 'express';
import { sendError } from '../lib/sendError';
import { safeRouter } from '../middleware/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { requirePermission, assertBranchAccess, branchScope, can, NO_BRANCH, branchFilter, byBranch, rowInBranches, oneBranchOnly, type BranchFilter } from '../middleware/rbac';
import { guardBranch, idsOfBusiness, branchOfBusiness } from '../lib/branchGuard';   // A494; A564: branchOfBusiness
import { supabase } from '../lib/supabase';
import { importKey } from '../lib/productImport';   // 2026-10-04
import { chunkIn } from '../lib/pgQuery';
import { resolveStockNotifications } from '../jobs/lowStockChecker';
import { hiddenWhileCounting, hiddenWhileCountingIn } from '../lib/stockTakeAccess';   // A394, A582
import { recordReceivedBatch, wantsBatch } from '../lib/batchStore';   // A413
import { actor } from '../lib/actor';
import { searchTerm, lookupLimit, requestQuantity, cleanNote, actingBranch, nextStatus, decidedMessage, SEARCH_MIN } from '../lib/transferRequests';   // A564

const router = safeRouter();
router.use(requireAuth);
// A490: cost prices, margins and cost values go out only to the owner, menu.costs or reports.costs (lib/costAccess.ts).
router.use(stripCostsUnlessAllowed(['total_amount']));

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function nextRef(table: string, prefix: string, businessId: string): Promise<string> {
  const { count } = await supabase
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq('business_id', businessId);
  const seq = String((count ?? 0) + 1).padStart(4, '0');
  return `${prefix}-${seq}`;
}

async function applyIngredientStockIn(
  items: { ingredient_id: string; quantity: number; unit_cost?: number | null }[],
  businessId: string,
  branchId: string,
  createdBy: string | null,
  movementType: 'restock' | 'adjustment' | 'opening',
  referenceNote: string,
) {
  for (const item of items) {
    if (!item.quantity || item.quantity <= 0) continue;

    // Atomic per-branch increment (no read-modify-write race).
    const { data: newQty, error } = await supabase.rpc('adjust_ingredient_stock', {
      p_ingredient_id: item.ingredient_id,
      p_branch_id:     branchId,
      p_business_id:   businessId,
      p_delta:         item.quantity,
    });
    if (error) throw error;

    // Keep the catalogue's last-known unit cost fresh (business-level field).
    if (item.unit_cost != null) {
      await supabase.from('ingredients')
        .update({ unit_cost: item.unit_cost, updated_at: new Date().toISOString() })
        .eq('id', item.ingredient_id).eq('business_id', businessId);
    }

    await supabase.from('ingredient_stock_movements').insert({
      business_id: businessId, ingredient_id: item.ingredient_id, branch_id: branchId,
      movement_type: movementType, quantity_change: item.quantity,
      quantity_after: newQty, notes: referenceNote, created_by: createdBy,
    });
  }
}

async function applyProductStockIn(
  items: { product_id: string; quantity: number }[],
  branchId: string, createdBy: string,
  movementType: 'restock' | 'transfer_in', referenceNote: string,
) {
  // Fetch sold_by and pieces_per_unit for all products in one query
  const productIds = items.map(i => i.product_id);
  const { data: productMeta } = await supabase
    .from('products')
    .select('id, sold_by, pieces_per_unit')
    .in('id', productIds);
  const metaMap = new Map((productMeta ?? []).map((p: any) => [p.id, p]));

  for (const item of items) {
    if (!item.quantity || item.quantity <= 0) continue;
    const meta = metaMap.get(item.product_id);
    const isByPiece = meta?.sold_by === 'piece';
    const piecesPerUnit = meta?.pieces_per_unit ?? 1;

    // Atomic per-branch increment. Previously this read quantity (a STRING from
    // PostgREST), added item.quantity to it, and wrote the result — so "10.00"
    // + 5 became "10.005" and receiving stock did almost nothing. The RPC does
    // the arithmetic in Postgres under a row lock, closing both the string bug
    // and the read-modify-write race.
    const pieceDelta = isByPiece ? item.quantity * piecesPerUnit : 0;
    const { data: adjusted, error: adjErr } = await supabase.rpc('adjust_product_stock', {
      p_product_id:  item.product_id,
      p_branch_id:   branchId,
      p_qty_delta:   item.quantity,
      p_piece_delta: pieceDelta,
    });
    if (adjErr) throw adjErr;

    // rpc returns a one-row set: [{ quantity, qty_pieces }]
    const row = Array.isArray(adjusted) ? adjusted[0] : adjusted;
    const newQty       = Number(row?.quantity ?? 0);
    const newQtyPieces = Number(row?.qty_pieces ?? 0);

    const noteWithPieces = isByPiece
      ? `${referenceNote} (+${item.quantity * piecesPerUnit} pieces)`
      : referenceNote;

    await supabase.from('stock_movements').insert({
      product_id: item.product_id, branch_id: branchId,
      movement_type: movementType,
      quantity_change: item.quantity,
      quantity_after: isByPiece ? newQtyPieces : newQty,
      notes: noteWithPieces,
      created_by: createdBy,
    });
  }
}

async function applyProductStockOut(
  items: { product_id: string; quantity: number }[],
  branchId: string, createdBy: string,
  movementType: 'transfer_out' | 'write_off', referenceNote: string,
) {
  for (const item of items) {
    if (!item.quantity || item.quantity <= 0) continue;
    const { data: current } = await supabase.from('stock_levels')
      .select('quantity, low_stock_threshold').eq('product_id', item.product_id).eq('branch_id', branchId).maybeSingle();
    const newQty = Math.max(0, (current?.quantity ?? 0) - item.quantity);
    await supabase.from('stock_levels').upsert(
      { product_id: item.product_id, branch_id: branchId, quantity: newQty, low_stock_threshold: current?.low_stock_threshold ?? 5, updated_at: new Date().toISOString() },
      { onConflict: 'product_id,branch_id' },
    );
    await supabase.from('stock_movements').insert({ product_id: item.product_id, branch_id: branchId, movement_type: movementType, quantity_change: -item.quantity, quantity_after: newQty, notes: referenceNote, created_by: createdBy });
  }
}

// =============================================================================
// INGREDIENTS
// =============================================================================

// A494: deliberately NO permission gate — the POS reads the ingredient list (packaging, what an option takes stock
// from) and a cashier's role need not hold inventory.view. It is branch-locked (branchScope; a branchless non-owner
// gets the branch that matches nothing), sends no cost (router strip: unit_cost) and is blind for counted items.
router.get('/ingredients', async (req, res) => {
  const { status, category, packaging } = req.query as Record<string, string>;
  const bf = branchFilter(req);   // A582: one branch, all, or a partner's set
  const scopedBranch = bf.kind === 'one' ? bf.id : null; // staff -> their branch; owner -> ?branch_id or null (all)

  let query = supabase.from('ingredients')
    .select('*, ingredient_stock_levels ( branch_id, current_stock, reorder_level )')
    .eq('business_id', req.businessId)
    .order('category', { ascending: true })
    .order('name',     { ascending: true });
  if (status)   query = query.eq('status', status);
  if (category) query = query.eq('category', category);
  if (packaging === 'true')  query = query.eq('is_packaging', true);
  if (packaging === 'false') query = query.eq('is_packaging', false);
  const { data, error } = await query;
  if (error) { sendError(res, error); return; }

  // Flatten per-branch stock into the current_stock/reorder_level fields the UI
  // already reads. Staff see their branch; owner (no branch filter) sees the
  // business-wide total plus a per-branch breakdown in `branch_stock`.
  const shaped = (data ?? []).map((ing: any) => {
    const levels = ing.ingredient_stock_levels ?? [];
    let current_stock = 0;
    let reorder_level = 0;
    if (scopedBranch) {
      const lvl = levels.find((l: any) => l.branch_id === scopedBranch);
      current_stock = Number(lvl?.current_stock ?? 0);
      reorder_level = Number(lvl?.reorder_level ?? 0);
    } else {
      // A582: a partner's set — the sum of their branches only, and only their branches' rows below
      current_stock = levels.filter((l: any) => rowInBranches(bf, l.branch_id)).reduce((sum: number, l: any) => sum + Number(l.current_stock ?? 0), 0);
    }
    const { ingredient_stock_levels, ...rest } = ing;
    // A494: a branch-scoped caller gets their own branch's row only — every branch's levels went to everyone.
    return { ...rest, current_stock, reorder_level, branch_stock: levels.filter((l: any) => rowInBranches(bf, l.branch_id)) };
  });
  // A394: blind count — the counted ingredients' figures are hidden from someone who may not change stock.
  const hide = await hiddenWhileCountingIn(req, bf);
  res.json(hide.size ? shaped.map((i: any) => hide.has(`i:${i.id}`) ? { ...i, current_stock: null, branch_stock: [], counting: true } : i) : shaped);
});

/** A494: a cost value was actually sent (an empty field from a form that never showed the cost is not one). */
const costSent = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

router.post('/ingredients', requirePermission('ingredients.manage'), async (req, res) => {
  const { name, category, unit, unit_cost, notes, is_packaging } = req.body;
  // A494: an ingredient's cost is menu.costs, as a product's cost price is (routes/products.ts).
  // A595: setting a cost is changing it — menu.costs_edit (a part of menu.costs).
  if (costSent(unit_cost) && !can(req, 'menu.costs_edit')) { res.status(403).json({ error: 'Forbidden', detail: 'Missing permission: menu.costs_edit' }); return; }
  if (!name?.trim()) { res.status(400).json({ error: 'name is required' }); return; }
  if (!unit?.trim()) { res.status(400).json({ error: 'unit is required' }); return; }

  // Catalogue entry only — a business-level definition with NO stock. Stock
  // arrives per-branch via receiving (GRN) or an owner adjustment. reorder_level
  // is per-branch now (ingredient_stock_levels), set when stock is first added.
  const { data, error } = await supabase.from('ingredients').insert({
    business_id: req.businessId, name: name.trim(),
    category: category?.trim() || null, unit: unit.trim(),
    unit_cost: unit_cost != null ? Number(unit_cost) : null,
    notes: notes?.trim() || null,
    is_packaging: !!is_packaging,
  }).select().single();

  if (error) { sendError(res, error); return; }
  res.status(201).json(data);
});

// H13: any authenticated user could rewrite an ingredient's cost basis here —
// the quantity door (POST /:id/adjust below) was gated and logged, this one
// wasn't. ingredients.manage is already owner-only (defaultRolePermissions.ts),
// so gating the whole endpoint with it closes every field, not just unit_cost.
// POST /api/stock/ingredients/bulk — CSV bulk import of ingredients WITH opening
// stock (A141). Mirrors POST /api/products/bulk: ≤500 rows; a re-import UPDATES by
// (lower-cased) name rather than duplicating. Per the owner's 08-23 scope note the
// import also seeds OPENING STOCK — but only for ingredients it CREATES, written
// through the same `adjust_ingredient_stock` RPC + 'opening' ingredient_stock_movement
// a manual adjustment uses, so bulk-seeded and hand-entered stock are attributed
// identically. Opening stock is deliberately NOT re-applied on the update path, so
// re-importing to fix a name or cost cannot double-add stock.
router.post('/ingredients/bulk', requirePermission('ingredients.manage'), async (req, res) => {
  const { rows, branch_id } = req.body as { rows: any[]; branch_id: string };
  if (!Array.isArray(rows) || rows.length === 0) { res.status(400).json({ error: 'rows array is required' }); return; }
  if (rows.length > 500) { res.status(400).json({ error: 'Maximum 500 rows per import' }); return; }
  // Opening stock and reorder levels are per-branch, so a branch is required and
  // scope-checked even when a row carries no opening quantity.
  if (!branch_id) { res.status(400).json({ error: 'branch_id is required (opening stock is per-branch)' }); return; }
  if (!assertBranchAccess(req, branch_id)) { res.status(403).json({ error: 'No access to that branch', code: 'BRANCH_SCOPE' }); return; }

  // Existing ingredients by lower-cased name → re-import updates, never duplicates.
  const { data: existing } = await supabase
    .from('ingredients').select('id, name').eq('business_id', req.businessId);
  const byName: Record<string, string> = {};
  for (const ing of (existing ?? []) as { id: string; name: string }[]) {
    const key = importKey(ing.name);   // 2026-10-04: hidden / double spaces and case never make a second ingredient
    if (key && !(key in byName)) byName[key] = ing.id;   // first wins
  }

  if (!(await guardBranch(req, res, branch_id))) return;   // A494: the owner's branch must be this business's too
  const createdBy = req.isOwner ? null : req.userId ?? null;
  // A494: the cost column is applied only for menu.costs (as the product import) — otherwise left as it is.
  const mayCost = can(req, 'menu.costs_edit');   // A595: the cost column changes costs
  const results = { created: 0, updated: 0, stocked: 0, errors: [] as { row: number; error: string }[] };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      if (!row.name?.trim()) { results.errors.push({ row: i + 1, error: 'name is required' }); continue; }
      if (!row.unit?.trim()) { results.errors.push({ row: i + 1, error: 'unit is required' }); continue; }

      const unitCost = row.unit_cost != null && row.unit_cost !== '' ? Number(row.unit_cost) : null;
      if (unitCost != null && (isNaN(unitCost) || unitCost < 0)) { results.errors.push({ row: i + 1, error: `Invalid unit_cost: ${row.unit_cost}` }); continue; }
      const opening = row.opening_stock != null && row.opening_stock !== '' ? Number(row.opening_stock) : 0;
      if (isNaN(opening) || opening < 0) { results.errors.push({ row: i + 1, error: `Invalid opening_stock: ${row.opening_stock}` }); continue; }
      const reorder = row.reorder_level != null && row.reorder_level !== '' ? Number(row.reorder_level) : null;
      if (reorder != null && (isNaN(reorder) || reorder < 0)) { results.errors.push({ row: i + 1, error: `Invalid reorder_level: ${row.reorder_level}` }); continue; }

      const key = importKey(row.name);
      const fields: Record<string, unknown> = {
        business_id:  req.businessId,
        name:         row.name.trim(),
        category:     row.category?.trim() || null,
        unit:         row.unit.trim(),
        ...(mayCost ? { unit_cost: unitCost } : {}),
        notes:        row.notes?.trim() || null,
        is_packaging: row.is_packaging === 'true' || row.is_packaging === true,
      };

      let ingredientId = byName[key];
      let isNew = false;
      if (ingredientId) {
        await supabase.from('ingredients')
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq('id', ingredientId).eq('business_id', req.businessId);
        results.updated++;
      } else {
        const { data: ins, error: insErr } = await supabase.from('ingredients').insert(fields).select('id').single();
        if (insErr) { results.errors.push({ row: i + 1, error: insErr.message }); continue; }
        ingredientId = (ins as { id: string }).id;
        byName[key] = ingredientId;   // a duplicate name later in the same file updates this one
        results.created++;
        isNew = true;
      }

      // Opening stock: only on CREATE, so a re-import can't double-add. Same path
      // as a manual adjustment (movement_type 'opening').
      if (isNew && opening > 0) {
        await applyIngredientStockIn(
          [{ ingredient_id: ingredientId, quantity: opening, unit_cost: mayCost ? unitCost : null }],
          req.businessId, branch_id, createdBy, 'opening', 'Bulk import opening stock',
        );
        results.stocked++;
      }

      // Per-branch reorder level (idempotent upsert; safe on create or update).
      if (reorder != null) {
        await supabase.from('ingredient_stock_levels').upsert(
          { business_id: req.businessId, ingredient_id: ingredientId, branch_id, reorder_level: reorder, updated_at: new Date().toISOString() },
          { onConflict: 'ingredient_id,branch_id' },
        );
      }
    } catch (e: any) {
      results.errors.push({ row: i + 1, error: e?.message ?? 'row failed' });
    }
  }

  res.json(results);
});

router.patch('/ingredients/:id', requirePermission('ingredients.manage'), async (req, res) => {
  const { name, category, unit, unit_cost, reorder_level, notes, status, is_packaging } = req.body;
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (name !== undefined)          updates.name          = name?.trim();
  if (category !== undefined)      updates.category      = category?.trim() || null;
  if (unit !== undefined)          updates.unit          = unit?.trim();
  if (unit_cost !== undefined)     updates.unit_cost     = unit_cost != null ? Number(unit_cost) : null;
  if (reorder_level !== undefined) updates.reorder_level = Number(reorder_level);
  if (notes !== undefined)         updates.notes         = notes?.trim() || null;
  if (status !== undefined)        updates.status        = status;
  if (is_packaging !== undefined)  updates.is_packaging  = !!is_packaging;

  // A494: changing the cost is menu.costs. A form that never showed the cost sends it empty — ignored, not a change.
  if (updates.unit_cost !== undefined && !can(req, 'menu.costs_edit')) {   // A595: changing it is menu.costs_edit
    if (costSent(unit_cost)) {
      const { data: cur } = await supabase.from('ingredients').select('unit_cost').eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
      if (!cur) { res.status(404).json({ error: 'Ingredient not found' }); return; }
      const was = (cur as { unit_cost: unknown }).unit_cost;
      if (was === null || was === undefined || Number(was) !== Number(unit_cost)) {
        res.status(403).json({ error: 'Forbidden', detail: 'Missing permission: menu.costs_edit' }); return;
      }
    }
    delete updates.unit_cost;   // empty, or the same value: nothing changes
  }

  // Read the current cost first (only when it's actually changing) so the
  // audit row captures a real before/after, not just the new value.
  const costChanging = updates.unit_cost !== undefined;
  const previous = costChanging
    ? (await supabase.from('ingredients').select('unit_cost').eq('id', req.params.id).eq('business_id', req.businessId).single()).data
    : null;

  const { data, error } = await supabase.from('ingredients').update(updates)
    .eq('id', req.params.id).eq('business_id', req.businessId).select().single();
  if (error) { sendError(res, error); return; }
  if (!data) { res.status(404).json({ error: 'Ingredient not found' }); return; }

  if (costChanging && Number(previous?.unit_cost ?? null) !== Number(updates.unit_cost ?? null)) {
    await supabase.from('ingredient_cost_history').insert({
      business_id: req.businessId, ingredient_id: req.params.id,
      old_unit_cost: previous?.unit_cost ?? null, new_unit_cost: updates.unit_cost,
      changed_by: req.userId,
    });
  }

  res.json(data);
});

router.post('/ingredients/:id/adjust', requirePermission('inventory.adjust'), async (req, res) => {
  const { branch_id, type, quantity, notes, expiry_date, batch_no } = req.body as
    { branch_id: string; type: 'add' | 'remove' | 'set'; quantity: number; notes?: string; expiry_date?: string; batch_no?: string };

  if (!branch_id) { res.status(400).json({ error: 'branch_id is required' }); return; }
  if (!assertBranchAccess(req, branch_id)) { res.status(403).json({ error: 'No access to that branch', code: 'BRANCH_SCOPE' }); return; }
  if (!['add', 'remove', 'set'].includes(type)) { res.status(400).json({ error: 'type must be add, remove, or set' }); return; }
  if (quantity == null || quantity < 0) { res.status(400).json({ error: 'quantity must be >= 0' }); return; }
  // A494: the ingredient and the branch must both be this business's (the owner passes assertBranchAccess for any id).
  if (!(await guardBranch(req, res, branch_id))) return;
  if (!(await idsOfBusiness('ingredients', req.businessId, [req.params.id]))) { res.status(404).json({ error: 'Ingredient not found' }); return; }

  // Read the branch level once (manual, low-frequency op) to compute the delta;
  // the RPC still performs the write atomically.
  const { data: lvl } = await supabase.from('ingredient_stock_levels')
    .select('current_stock').eq('ingredient_id', req.params.id).eq('branch_id', branch_id).maybeSingle();
  const current = Number(lvl?.current_stock ?? 0);

  const target = type === 'add' ? current + quantity
               : type === 'remove' ? Math.max(0, current - quantity)
               : quantity; // set
  const delta = target - current;

  const { data: newQty, error } = await supabase.rpc('adjust_ingredient_stock', {
    p_ingredient_id: req.params.id, p_branch_id: branch_id,
    p_business_id: req.businessId, p_delta: delta,
  });
  if (error) { sendError(res, error); return; }

  await supabase.from('ingredient_stock_movements').insert({
    business_id: req.businessId, ingredient_id: req.params.id, branch_id,
    movement_type: 'adjustment', quantity_change: delta, quantity_after: newQty,
    notes: notes?.trim() || `Manual ${type}`, created_by: req.userId,
  });

  // A413: stock added with an expiry date or a batch number records the batch (never fails the add).
  let batchWarning: string | undefined;
  if (type === 'add' && delta > 0 && wantsBatch(expiry_date, batch_no)) {
    const out = await recordReceivedBatch({ businessId: req.businessId, branchId: branch_id, kind: 'ingredient', itemId: req.params.id,
      quantity: delta, expiry: expiry_date, batchNo: batch_no, source: 'restock', sourceRef: notes?.trim()?.slice(0, 120) || null, by: await actor(req) });
    if (out.ok === false) batchWarning = out.error;
  }

  res.json({ ingredient_id: req.params.id, branch_id, current_stock: newQty, ...(batchWarning ? { batch_warning: batchWarning } : {}) });
});

// Set the per-branch reorder level for an ingredient (owner-only). Upserts the
// (ingredient, branch) row; current_stock is preserved on update.
// A595: reorder levels are their own part (inventory.reorder, of inventory.adjust and inventory.receive). An ingredient's
// level was inventory.adjust's alone, so it still needs that too — a storekeeper (receiving) gains nothing.
router.patch('/ingredients/:id/reorder', requirePermission('inventory.reorder'), requirePermission('inventory.adjust'), async (req, res) => {
  const { branch_id, reorder_level } = req.body as { branch_id: string; reorder_level: number };
  if (!branch_id) { res.status(400).json({ error: 'branch_id is required' }); return; }
  if (!assertBranchAccess(req, branch_id)) { res.status(403).json({ error: 'No access to that branch', code: 'BRANCH_SCOPE' }); return; }
  if (reorder_level == null || Number(reorder_level) < 0) { res.status(400).json({ error: 'reorder_level must be >= 0' }); return; }
  if (!(await guardBranch(req, res, branch_id))) return;   // A494
  if (!(await idsOfBusiness('ingredients', req.businessId, [req.params.id]))) { res.status(404).json({ error: 'Ingredient not found' }); return; }

  const { data, error } = await supabase
    .from('ingredient_stock_levels')
    .upsert(
      { business_id: req.businessId, ingredient_id: req.params.id, branch_id, reorder_level: Number(reorder_level), updated_at: new Date().toISOString() },
      { onConflict: 'ingredient_id,branch_id' },
    )
    .select('current_stock, reorder_level')
    .single();
  if (error) { sendError(res, error); return; }
  res.json({ ingredient_id: req.params.id, branch_id, ...data });
});

// A494: was open to any signed-in user and every branch — inventory.view, the caller's branch (the owner's choice),
// and while that branch counts the item the level after each movement is not sent to someone counting blind.
router.get('/ingredients/:id/movements', requirePermission('inventory.view'), async (req, res) => {
  const { limit = '50' } = req.query as Record<string, string>;
  const bf = branchFilter(req);   // A582
  let q = supabase.from('ingredient_stock_movements')
    .select('*, users ( name )')
    .eq('ingredient_id', req.params.id).eq('business_id', req.businessId)
    .order('created_at', { ascending: false }).limit(Math.min(Number(limit) || 50, 200));
  q = byBranch(q, bf);
  const { data, error } = await q;
  if (error) { sendError(res, error); return; }
  const hide = await hiddenWhileCountingIn(req, bf);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  res.json(hide.has(`i:${req.params.id}`) ? rows.map((m) => ({ ...m, quantity_after: null, counting: true })) : rows);
});

// =============================================================================
// SUPPLIERS
// =============================================================================

// H13: suppliers/POs were reachable by any authenticated user (10 endpoints).
// Gated with inventory.receive — same manager-tier permission GRN already
// uses, since ordering/managing suppliers is the routine step just before it.
router.get('/suppliers', requirePermission('inventory.receive'), async (req, res) => {
  const { status } = req.query as Record<string, string>;
  let query = supabase.from('suppliers').select('*').eq('business_id', req.businessId).order('name');
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// A595 (docs/PERMISSIONS-AUDIT.md F9): adding, changing and removing suppliers is its own part of inventory.receive
// (suppliers.manage — migration 176 gave it to every holder); seeing them stays with receiving.
router.post('/suppliers', requirePermission('suppliers.manage'), async (req, res) => {
  const { name, contact_name, email, phone, address, notes } = req.body;
  if (!name) { res.status(400).json({ error: 'name is required' }); return; }
  const { data, error } = await supabase.from('suppliers')
    .insert({ business_id: req.businessId, name, contact_name, email, phone, address, notes })
    .select().single();
  if (error) { sendError(res, error); return; }
  res.status(201).json(data);
});

router.patch('/suppliers/:id', requirePermission('suppliers.manage'), async (req, res) => {   // A595
  const { name, contact_name, email, phone, address, notes, status } = req.body;
  const { data, error } = await supabase.from('suppliers')
    .update({ name, contact_name, email, phone, address, notes, status, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).eq('business_id', req.businessId).select().single();
  if (error) { sendError(res, error); return; }
  res.json(data);
});

// Already a soft delete (flips status to 'inactive', no row removed).
router.delete('/suppliers/:id', requirePermission('suppliers.manage'), async (req, res) => {   // A595
  const { error } = await supabase.from('suppliers')
    .update({ status: 'inactive', updated_at: new Date().toISOString() })
    .eq('id', req.params.id).eq('business_id', req.businessId);
  if (error) { sendError(res, error); return; }
  res.status(204).send();
});

// =============================================================================
// PURCHASE ORDERS  (ordering INGREDIENTS, not products)
// =============================================================================

router.get('/purchase-orders', requirePermission('inventory.receive'), async (req, res) => {
  const { status, supplier_id, limit = '50' } = req.query as Record<string, string>;
  const bf = branchFilter(req);   // A494: a manager sees their branch's orders; the owner the chosen branch, or all; A582: a partner's set
  let query = supabase.from('purchase_orders')
    .select(`*, suppliers ( id, name ),
      purchase_order_items ( id, ingredient_id, quantity_ordered, unit_cost, quantity_received, ingredients ( id, name, unit ) )`)
    .eq('business_id', req.businessId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(Math.min(Number(limit), 200));
  if (status)      query = query.eq('status', status);
  if (supplier_id) query = query.eq('supplier_id', supplier_id);
  query = byBranch(query, bf);
  const { data, error } = await query;
  if (error) { sendError(res, error); return; }
  // Derive total from the actual line items so a stale stored total_amount can never
  // disagree with the items shown (e.g. a cancelled/edited PO with 0 items).
  const withTotals = (data ?? []).map((po: any) => ({
    ...po,
    total_amount: (po.purchase_order_items ?? []).reduce(
      (s: number, it: any) => s + Number(it.unit_cost ?? 0) * Number(it.quantity_ordered ?? 0), 0),
  }));
  res.json(withTotals);
});

router.get('/purchase-orders/:id', requirePermission('inventory.receive'), async (req, res) => {
  const { data, error } = await supabase.from('purchase_orders')
    .select(`*, suppliers ( id, name, email, phone ),
      purchase_order_items ( id, ingredient_id, quantity_ordered, unit_cost, quantity_received, ingredients ( id, name, unit ) )`)
    .eq('id', req.params.id).eq('business_id', req.businessId).is('deleted_at', null).single();
  if (error || !data) { res.status(404).json({ error: 'Purchase order not found' }); return; }
  if (!assertBranchAccess(req, (data as any).branch_id)) { res.status(404).json({ error: 'Purchase order not found' }); return; }   // A494
  const total_amount = ((data as any).purchase_order_items ?? []).reduce(
    (s: number, it: any) => s + Number(it.unit_cost ?? 0) * Number(it.quantity_ordered ?? 0), 0);
  res.json({ ...data, total_amount });
});

// A595 (F9): raising, changing and cancelling purchase orders is its own part of inventory.receive (inventory.order);
// reading them stays with receiving.
router.post('/purchase-orders', requirePermission('inventory.order'), async (req, res) => {
  const { branch_id, supplier_id, order_date, expected_date, notes, items = [] } = req.body;
  if (!branch_id)    { res.status(400).json({ error: 'branch_id is required' }); return; }
  if (!assertBranchAccess(req, branch_id)) { res.status(403).json({ error: 'No access to that branch', code: 'BRANCH_SCOPE' }); return; }
  if (!Array.isArray(items) || !items.length) { res.status(400).json({ error: 'At least one item is required' }); return; }
  // A494: the branch (the owner's too), the supplier and every ingredient must be this business's.
  if (!(await guardBranch(req, res, branch_id))) return;
  if (supplier_id && !(await idsOfBusiness('suppliers', req.businessId, [supplier_id]))) { res.status(400).json({ error: 'That supplier is not this business\'s.' }); return; }
  if (items.some((i: any) => !i?.ingredient_id) || !(await idsOfBusiness('ingredients', req.businessId, items.map((i: any) => i.ingredient_id)))) {
    res.status(400).json({ error: 'An item is not in this business\'s ingredients.' }); return;
  }
  // A494: a cost typed by someone without menu.costs is dropped — the line takes the ingredient's stored cost.
  if (!can(req, 'menu.costs')) {
    const { data: ings } = await supabase.from('ingredients').select('id, unit_cost').eq('business_id', req.businessId)
      .in('id', [...new Set(items.map((i: any) => String(i.ingredient_id)))]);
    const cost = new Map(((ings ?? []) as Array<{ id: string; unit_cost: number | null }>).map((g) => [g.id, g.unit_cost]));
    for (const i of items as any[]) i.unit_cost = cost.get(String(i.ingredient_id)) ?? 0;
  }

  const po_number   = await nextRef('purchase_orders', 'PO', req.businessId);
  const totalAmount = items.reduce((s: number, i: any) => s + Number(i.unit_cost ?? 0) * Number(i.quantity_ordered ?? 0), 0);

  const { data: po, error: poErr } = await supabase.from('purchase_orders').insert({
    business_id: req.businessId, branch_id,
    supplier_id: supplier_id || null, po_number,
    order_date: order_date || new Date().toISOString().slice(0, 10),
    expected_date: expected_date || null, notes: notes || null,
    total_amount: totalAmount, created_by: req.userId, status: 'draft',
  }).select().single();
  if (poErr) { sendError(res, poErr); return; }

  const lineItems = items.map((i: any) => ({
    purchase_order_id: po.id, ingredient_id: i.ingredient_id,
    quantity_ordered: Number(i.quantity_ordered), unit_cost: Number(i.unit_cost ?? 0), quantity_received: 0,
  }));

  const { error: itemErr } = await supabase.from('purchase_order_items').insert(lineItems);
  if (itemErr) { sendError(res, itemErr); return; }
  res.status(201).json({ ...po, purchase_order_items: lineItems });
});

router.patch('/purchase-orders/:id', requirePermission('inventory.order'), async (req, res) => {   // A595
  const { status, notes, expected_date, supplier_id } = req.body;
  const { data: current } = await supabase.from('purchase_orders')
    .select('status, branch_id').eq('id', req.params.id).eq('business_id', req.businessId).single();
  if (!current)                        { res.status(404).json({ error: 'Purchase order not found' }); return; }
  if (!assertBranchAccess(req, current.branch_id)) { res.status(403).json({ error: 'That purchase order is another branch\'s.' }); return; }   // A494
  if (supplier_id && !(await idsOfBusiness('suppliers', req.businessId, [supplier_id]))) { res.status(400).json({ error: 'That supplier is not this business\'s.' }); return; }
  if (current.status === 'cancelled')  { res.status(409).json({ error: 'Cannot modify a cancelled purchase order' }); return; }
  if (current.status === 'received' && status && status !== 'received') { res.status(409).json({ error: 'Cannot change status of a fully-received purchase order' }); return; }
  if (status === 'cancelled')          { res.status(409).json({ error: 'Use POST /purchase-orders/:id/cancel to cancel a PO' }); return; }
  const { data, error } = await supabase.from('purchase_orders')
    .update({ status, notes, expected_date, supplier_id, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).eq('business_id', req.businessId).select().single();
  if (error) { sendError(res, error); return; }
  res.json(data);
});

router.post('/purchase-orders/:id/cancel', requirePermission('inventory.order'), async (req, res) => {   // A595
  const { reason } = req.body as { reason?: string };
  const { data: po } = await supabase.from('purchase_orders')
    .select('status, notes, po_number, branch_id').eq('id', req.params.id).eq('business_id', req.businessId).single();
  if (!po)                        { res.status(404).json({ error: 'Purchase order not found' }); return; }
  if (!assertBranchAccess(req, po.branch_id)) { res.status(403).json({ error: 'That purchase order is another branch\'s.' }); return; }   // A494
  if (po.status === 'cancelled')  { res.status(409).json({ error: 'Already cancelled' }); return; }
  if (po.status === 'received')   { res.status(409).json({ error: 'Cannot cancel a fully-received PO' }); return; }
  if (po.status === 'draft')      { res.status(409).json({ error: 'Delete draft POs instead of cancelling' }); return; }
  const cancelNote   = reason?.trim() ? `[Cancelled] ${reason.trim()}` : '[Cancelled]';
  const updatedNotes = po.notes ? `${po.notes}\n${cancelNote}` : cancelNote;
  const { data, error } = await supabase.from('purchase_orders')
    .update({ status: 'cancelled', notes: updatedNotes, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).eq('business_id', req.businessId).select().single();
  if (error) { sendError(res, error); return; }
  res.json(data);
});

// Soft delete (audit H13 — this used to be a real DELETE of a procurement
// record). Still draft-only, same as before; just preserved instead of purged.
router.delete('/purchase-orders/:id', requirePermission('inventory.order'), async (req, res) => {   // A595
  const { data: po } = await supabase.from('purchase_orders')
    .select('status, branch_id').eq('id', req.params.id).eq('business_id', req.businessId).single();
  if (!po)                   { res.status(404).json({ error: 'Purchase order not found' }); return; }
  if (!assertBranchAccess(req, po.branch_id)) { res.status(403).json({ error: 'That purchase order is another branch\'s.' }); return; }   // A494
  if (po.status !== 'draft') { res.status(409).json({ error: 'Only draft purchase orders can be deleted' }); return; }
  const { error } = await supabase.from('purchase_orders')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', req.params.id).eq('business_id', req.businessId);
  if (error) { sendError(res, error); return; }
  res.status(204).send();
});

// =============================================================================
// GOODS RECEIVED NOTES  (receiving INGREDIENTS)
// =============================================================================

// A494: was open to any signed-in user, every branch — inventory.receive (as recording one), the caller's branch.
router.get('/grn', requirePermission('inventory.receive'), async (req, res) => {
  const { purchase_order_id, limit = '50' } = req.query as Record<string, string>;
  const bf = branchFilter(req);   // A582
  let query = supabase.from('goods_received_notes')
    .select(`*, purchase_orders ( po_number ),
      grn_items ( id, ingredient_id, quantity_received, unit_cost, ingredients ( name, unit ) )`)
    .eq('business_id', req.businessId)
    .order('created_at', { ascending: false }).limit(Math.min(Number(limit), 200));
  if (purchase_order_id) query = query.eq('purchase_order_id', purchase_order_id);
  query = byBranch(query, bf);
  const { data, error } = await query;
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

router.post('/grn', requirePermission('inventory.receive'), async (req, res) => {
  const { branch_id, purchase_order_id, received_date, notes, items = [] } = req.body;
  if (!branch_id)    { res.status(400).json({ error: 'branch_id is required' }); return; }
  if (!items.length) { res.status(400).json({ error: 'At least one item is required' }); return; }
  // Audit 2026-10-14: the body's branch was never checked — a manager could receive stock into another branch, and
  // (owners pass assertBranchAccess for any id) into another business's. The PO it receives against must be ours too.
  if (!assertBranchAccess(req, branch_id)) { res.status(403).json({ error: 'No access to that branch', code: 'BRANCH_SCOPE' }); return; }
  const { data: grnBranch } = await supabase.from('branches')
    .select('id').eq('id', branch_id).eq('business_id', req.businessId).maybeSingle();
  if (!grnBranch) { res.status(404).json({ error: 'Branch not found in this business' }); return; }
  let poCost = new Map<string, number | null>();
  if (purchase_order_id) {
    const { data: grnPo } = await supabase.from('purchase_orders')
      .select('id, branch_id').eq('id', purchase_order_id).eq('business_id', req.businessId).maybeSingle();
    if (!grnPo) { res.status(404).json({ error: 'Purchase order not found' }); return; }
    // A494: receiving against a PO is that PO's branch's business — a manager cannot book another branch's order.
    if (!assertBranchAccess(req, (grnPo as { branch_id: string }).branch_id)) { res.status(403).json({ error: 'That purchase order is another branch\'s.' }); return; }
    const { data: poLines } = await supabase.from('purchase_order_items').select('ingredient_id, unit_cost').eq('purchase_order_id', purchase_order_id);
    poCost = new Map(((poLines ?? []) as Array<{ ingredient_id: string; unit_cost: number | null }>).map((l) => [l.ingredient_id, l.unit_cost]));
  }
  if (!Array.isArray(items) || items.some((i: any) => !i?.ingredient_id)
    || !(await idsOfBusiness('ingredients', req.businessId, items.map((i: any) => i.ingredient_id)))) {
    res.status(400).json({ error: 'An item is not in this business\'s ingredients.' }); return;
  }
  // A494: a cost typed by someone without menu.costs is dropped — the line keeps the PO's cost (else none), and the
  // catalogue's cost is not changed by it.
  const mayCost = can(req, 'menu.costs');
  if (!mayCost) for (const i of items as any[]) i.unit_cost = poCost.get(String(i.ingredient_id)) ?? null;

  const grn_number = await nextRef('goods_received_notes', 'GRN', req.businessId);

  const { data: grn, error: grnErr } = await supabase.from('goods_received_notes').insert({
    business_id: req.businessId, branch_id,
    purchase_order_id: purchase_order_id || null, grn_number,
    received_date: received_date || new Date().toISOString().slice(0, 10),
    notes: notes || null, received_by: req.userId,
  }).select().single();
  if (grnErr) { sendError(res, grnErr); return; }

  const lineItems = items.map((i: any) => ({
    grn_id: grn.id, ingredient_id: i.ingredient_id,
    quantity_received: Number(i.quantity_received),
    unit_cost: i.unit_cost != null ? Number(i.unit_cost) : null,
    notes: i.notes || null,
  }));
  const { error: itemErr } = await supabase.from('grn_items').insert(lineItems);
  if (itemErr) { sendError(res, itemErr); return; }

  await applyIngredientStockIn(
    items.map((i: any) => ({ ingredient_id: i.ingredient_id, quantity: Number(i.quantity_received), unit_cost: mayCost ? i.unit_cost : null })),
    req.businessId, branch_id, req.userId, 'restock', `GRN ${grn_number}`,
  );

  // A413: each line received with an expiry date or a batch number is a batch (never fails the GRN).
  const batchWarnings: string[] = [];
  const batchBy = await actor(req);
  for (const i of items as any[]) {
    if (!wantsBatch(i.expiry_date, i.batch_no) || !(Number(i.quantity_received) > 0)) continue;
    const out = await recordReceivedBatch({ businessId: req.businessId, branchId: branch_id, kind: 'ingredient', itemId: i.ingredient_id,
      quantity: Number(i.quantity_received), expiry: i.expiry_date, batchNo: i.batch_no, source: 'grn', sourceRef: grn_number, by: batchBy });
    if (out.ok === false) batchWarnings.push(out.error);
  }

  if (purchase_order_id) {
    const { data: poItems } = await supabase.from('purchase_order_items')
      .select('id, ingredient_id, quantity_ordered, quantity_received')
      .eq('purchase_order_id', purchase_order_id);
    if (poItems) {
      for (const poi of poItems) {
        const received = items.find((i: any) => i.ingredient_id === poi.ingredient_id);
        if (received) {
          await supabase.from('purchase_order_items')
            .update({ quantity_received: Number(poi.quantity_received) + Number(received.quantity_received) })
            .eq('id', poi.id);
        }
      }
      const { data: updated } = await supabase.from('purchase_order_items')
        .select('quantity_ordered, quantity_received').eq('purchase_order_id', purchase_order_id);
      if (updated) {
        const fullyReceived = updated.every(i => Number(i.quantity_received) >= Number(i.quantity_ordered));
        const anyReceived   = updated.some(i => Number(i.quantity_received) > 0);
        await supabase.from('purchase_orders')
          .update({ status: fullyReceived ? 'received' : anyReceived ? 'partial' : 'ordered', updated_at: new Date().toISOString() })
          .eq('id', purchase_order_id);
      }
    }
  }

  res.status(201).json({ ...grn, grn_items: lineItems, ...(batchWarnings.length ? { batch_warning: batchWarnings[0] } : {}) });
});

// =============================================================================
// STOCK TRANSFERS  (menu products — for minimart / retail branches)
// =============================================================================

// A494: was open to any signed-in user and every branch — inventory.transfer, and only transfers from or to the
// caller's branch (the owner: the chosen branch, or all).
router.get('/transfers', requirePermission('inventory.transfer'), async (req, res) => {
  const { status, limit = '50' } = req.query as Record<string, string>;
  const bf = branchFilter(req);   // A582: a transfer from or to one of the caller's branches
  let query = supabase.from('stock_transfers')
    .select(`*, stock_transfer_items ( id, product_id, quantity, quantity_received, products ( name ) )`)
    .eq('business_id', req.businessId)
    .order('created_at', { ascending: false }).limit(Math.min(Number(limit), 200));
  if (status)    query = query.eq('status', status);
  query = fromOrTo(query, bf);
  const { data: found, error } = await query;
  if (error) { sendError(res, error); return; }
  const transfers = (found ?? []).filter((t: any) => rowInBranches(bf, t.from_branch_id) || rowInBranches(bf, t.to_branch_id));
  if (transfers.length) {
    const branchIds = [...new Set(transfers.flatMap(t => [t.from_branch_id, t.to_branch_id]))];
    const branches = await chunkIn<any>('branches', 'id', branchIds, q => q.select('id, name'));
    const bmap: Record<string, string> = {};
    (branches ?? []).forEach(b => { bmap[b.id] = b.name; });
    return res.json(transfers.map(t => ({ ...t, from_branch_name: bmap[t.from_branch_id] ?? 'Unknown', to_branch_name: bmap[t.to_branch_id] ?? 'Unknown' })));
  }
  res.json([]);
});

// ── Stock transfers (audit H11) ────────────────────────────────────────
//
// These two endpoints previously had no permission gate and no branch check, and
// POST wrote status:'received' while applying BOTH stock legs at once. The state
// machine the schema declares was never used, and PATCH accepted any transition
// from anyone and reversed nothing on cancel. Create a transfer, then cancel it:
// the stock stayed moved and the record said cancelled — which is how a
// shrinkage hole gets covered before a stock count.
//
// The state machine now actually runs:
//
//   pending  ──despatch──▶  in_transit  ──receive──▶  received   (terminal)
//      │                          │
//      └───────cancel──────────┼──────▶  cancelled  (terminal)
//                                 └─ reverses the stock-out
//
// Stock moves on the EDGES, never at creation:
//   despatch → stock-out at source        receive → stock-in at destination
//
// Between the two, the goods are genuinely in neither branch, which is the
// truth while a van is on the road. A transfer that is despatched and never
// received therefore shows up as missing stock instead of quietly balancing.

const TRANSFER_TRANSITIONS: Record<string, string[]> = {
  pending:    ['in_transit', 'cancelled'],
  in_transit: ['received', 'cancelled'],
  received:   [],            // terminal — see the note in the handler
  cancelled:  [],
};

router.post('/transfers', requirePermission('inventory.transfer'), async (req, res) => {
  const { from_branch_id, to_branch_id, notes, items = [] } = req.body;
  if (!from_branch_id || !to_branch_id) { res.status(400).json({ error: 'from_branch_id and to_branch_id are required' }); return; }
  if (from_branch_id === to_branch_id)  { res.status(400).json({ error: 'Source and destination branches must be different', code: 'SAME_BRANCH' }); return; }
  if (!items.length) { res.status(400).json({ error: 'At least one item is required' }); return; }

  // A218: a manager may INITIATE a transfer FROM their own branch (source access
  // required — you can only drain a branch you control) TO any other branch in the
  // business. Requiring access to the destination too (the previous rule) blocks a
  // single-branch manager from ever sending stock out, since they only have access
  // to their own branch. Pushing stock to another branch is within their authority:
  // it leaves their branch on despatch and the destination must still RECEIVE it
  // before it books. Owners keep full any→any access (assertBranchAccess is true for
  // every branch when isOwner).
  if (!assertBranchAccess(req, from_branch_id)) { res.status(403).json({ error: 'No access to the source branch' }); return; }
  const { data: destBranch } = await supabase.from('branches')
    .select('id').eq('id', to_branch_id).eq('business_id', req.businessId).maybeSingle();
  if (!destBranch) { res.status(404).json({ error: 'Destination branch not found in this business' }); return; }
  if (!(await guardBranch(req, res, from_branch_id, 'No access to the source branch'))) return;   // A494: the owner's source too

  const clean = items
    .map((i: any) => ({ product_id: i.product_id, quantity: Number(i.quantity) }))
    .filter((i: any) => i.product_id && Number.isFinite(i.quantity) && i.quantity > 0);
  if (!clean.length) { res.status(400).json({ error: 'Every item needs a product and a quantity greater than zero', code: 'INVALID_QUANTITY' }); return; }
  if (!(await idsOfBusiness('products', req.businessId, clean.map((i: any) => i.product_id)))) {   // A494
    res.status(400).json({ error: 'An item is not in this business\'s catalogue.' }); return;
  }

  let created: Awaited<ReturnType<typeof insertTransfer>>;
  try { created = await insertTransfer(req.businessId, from_branch_id, to_branch_id, notes || null, clean, req.userId); }
  catch (e) { sendError(res, e as Error); return; }

  res.status(201).json(created);
});

/**
 * A564: a transfer is created here and nowhere else — POST /transfers and an accepted request (POST
 * /requests/:id/accept) share it. 'pending': nothing has physically moved yet, so no stock is touched here.
 */
async function insertTransfer(businessId: string, fromBranchId: string, toBranchId: string, notes: string | null,
  items: Array<{ product_id: string; quantity: number }>, createdBy: string | null) {
  const transfer_number = await nextRef('stock_transfers', 'TRF', businessId);
  const { data: transfer, error: tErr } = await supabase.from('stock_transfers').insert({
    business_id: businessId, from_branch_id: fromBranchId, to_branch_id: toBranchId,
    transfer_number, status: 'pending', notes: notes || null, created_by: createdBy,
  }).select().single();
  if (tErr) throw tErr;
  const lineItems = items.map((i) => ({ transfer_id: transfer.id, product_id: i.product_id, quantity: i.quantity }));
  const { error: itemErr } = await supabase.from('stock_transfer_items').insert(lineItems);
  if (itemErr) throw itemErr;
  return { ...transfer, stock_transfer_items: lineItems };
}

/**
 * The despatch edge: stock leaves the source now, not at creation. A564: the one place it does — PATCH
 * /transfers/:id/status (in_transit) and an accepted request both come here. Returns the transfer's attribution.
 */
async function despatchStock(transfer: { from_branch_id: string; to_branch_id: string; transfer_number: string },
  lines: Array<{ product_id: string; quantity: number }>, userId: string | null, now: string) {
  await applyProductStockOut(lines, transfer.from_branch_id, userId as string, 'transfer_out',
    `Transfer ${transfer.transfer_number} → ${transfer.to_branch_id}`);
  return { despatched_by: userId, despatched_at: now };
}

router.patch('/transfers/:id/status', requirePermission('inventory.transfer'), async (req, res) => {
  // A203: the whole handler is wrapped so a failure in the stock RPCs
  // (applyProductStockIn/Out) can never escape as an unhandled async rejection —
  // in Express 4 that leaves the request hanging forever with no response, which
  // is exactly what made "Mark received" appear to hang. On error we return 500.
  try {
  const { status, reason, allow_same_user, received_items, receipt_note } = req.body;
  if (!['in_transit', 'received', 'cancelled'].includes(status)) {
    res.status(400).json({ error: "status must be 'in_transit', 'received' or 'cancelled'" });
    return;
  }

  const { data: transfer, error: fErr } = await supabase.from('stock_transfers')
    .select('*, stock_transfer_items ( product_id, quantity )')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (fErr) { sendError(res, fErr); return; }
  if (!transfer) { res.status(404).json({ error: 'Transfer not found' }); return; }

  if (!assertBranchAccess(req, transfer.from_branch_id) && !assertBranchAccess(req, transfer.to_branch_id)) {
    res.status(403).json({ error: 'No access to either branch on this transfer' }); return;
  }

  const from = String(transfer.status ?? 'pending');
  // A494: each edge is the branch it happens at. Despatch, and cancelling (before it left, or putting the goods back at
  // the source while in transit), are the SENDING branch's (or the owner's); receiving is the RECEIVING branch's. Either
  // branch could do any of them before.
  if ((status === 'in_transit' || status === 'cancelled') && !assertBranchAccess(req, transfer.from_branch_id)) {
    res.status(403).json({ error: 'Only the sending branch can despatch or cancel this transfer.', code: 'NOT_SOURCE' }); return;
  }
  if (status === 'received' && !assertBranchAccess(req, transfer.to_branch_id)) {
    res.status(403).json({ error: 'Only the receiving branch can confirm this transfer arrived.', code: 'NOT_DESTINATION' }); return;
  }
  const allowed = TRANSFER_TRANSITIONS[from] ?? [];
  if (!allowed.includes(status)) {
    // 409, not 400: the request is well formed, the transfer is simply not in a
    // state where it can happen. A received transfer cannot be cancelled — that
    // is the exact move this finding exists to stop, and reversing settled stock
    // days later is a stock adjustment with a reason, not a status change.
    res.status(409).json({
      error: allowed.length
        ? `A transfer that is '${from}' can only become ${allowed.map(a => `'${a}'`).join(' or ')}.`
        : `This transfer is '${from}', which is final. Correct it with a stock adjustment instead.`,
      code: 'invalid_transition', from, to: status,
    });
    return;
  }

  const lines = (transfer.stock_transfer_items ?? []).map((i: any) => ({
    product_id: i.product_id, quantity: Number(i.quantity),
  }));
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status, updated_at: now };

  if (status === 'in_transit') {
    // Stock leaves the source now, not at creation (despatchStock — A564: shared with an accepted request).
    Object.assign(patch, await despatchStock(transfer, lines, req.userId, now));

  } else if (status === 'received') {
    // Separation of duty. The point of a transfer is that two people agree the
    // goods that left are the goods that arrived; one person doing both is just
    // an adjustment with extra steps, and it is the move a shrinkage cover needs.
    //
    // Overridable rather than absolute, because a two-person shop at 6am is a
    // real situation and a rule that stops trading gets worked around. The
    // override is recorded in notes, so it is visible instead of silent.
    if (transfer.despatched_by && transfer.despatched_by === req.userId && !allow_same_user) {
      res.status(409).json({
        error: 'You despatched this transfer, so someone else should confirm it arrived. '
             + 'If nobody else is available, resend with allow_same_user: true — it will be recorded.',
        code: 'same_user_receipt',
      });
      return;
    }
    // A221: book what actually ARRIVED, not what was sent. The recipient keys a
    // received quantity per line; `quantity` on each item stays as the SENT figure
    // (the despatch record), so sent-vs-received is a visible audit trail. When a
    // caller sends no `received_items` (legacy / non-manager callers) we fall back
    // to the sent quantity, so existing behaviour is unchanged unless a received
    // quantity is supplied. A received line may be 0..sent (a short shipment); it
    // may not exceed what was despatched, and it may not invent a new product.
    const sentByProduct = new Map<string, number>(
      lines.map((l: { product_id: string; quantity: number }) => [l.product_id, Number(l.quantity)]),
    );
    const receivedRaw = Array.isArray(received_items) ? received_items : null;
    if (receivedRaw) {
      for (const r of receivedRaw) {
        if (!sentByProduct.has(r?.product_id)) {
          res.status(400).json({ error: 'A received line references a product that is not on this transfer.', code: 'unknown_received_line' });
          return;
        }
      }
    }
    const receivedLines = lines.map((l: { product_id: string; quantity: number }) => {
      if (!receivedRaw) return { product_id: l.product_id, quantity: Number(l.quantity) };
      const r = receivedRaw.find((x: any) => x.product_id === l.product_id);
      return { product_id: l.product_id, quantity: r ? Number(r.quantity_received) : 0 };
    });
    for (const rl of receivedLines) {
      const sent = Number(sentByProduct.get(rl.product_id) ?? 0);
      if (!Number.isFinite(rl.quantity) || rl.quantity < 0 || rl.quantity > sent) {
        res.status(400).json({
          error: `Received quantity must be between 0 and the sent quantity (${sent}) for every line.`,
          code: 'invalid_received_qty',
        });
        return;
      }
    }

    const toBook = receivedLines.filter(l => l.quantity > 0);
    await applyProductStockIn(toBook, transfer.to_branch_id, req.userId, 'transfer_in',
      `Transfer ${transfer.transfer_number} ← ${transfer.from_branch_id}`);
    // Persist what arrived, per line, so sent (quantity) vs received
    // (quantity_received) is on the record — the audit trail the recipient leaves.
    for (const rl of receivedLines) {
      await supabase.from('stock_transfer_items')
        .update({ quantity_received: rl.quantity })
        .eq('transfer_id', transfer.id).eq('product_id', rl.product_id);
    }
    if (receipt_note && String(receipt_note).trim()) {
      patch.receipt_note = String(receipt_note).trim();
    }
    // Booking the receipt is exactly the "received in the system" event that
    // clears a sold-beyond-stock warning at the destination (register A75).
    void resolveStockNotifications(
      req.businessId, transfer.to_branch_id, receivedLines.map(l => l.product_id),
    );
    patch.received_by = req.userId;
    patch.received_at = now;
    if (transfer.despatched_by === req.userId) {
      patch.notes = `${transfer.notes ? transfer.notes + '\n' : ''}Despatched and received by the same user.`;
    }

  } else if (status === 'cancelled') {
    if (!reason || !String(reason).trim()) {
      res.status(400).json({ error: 'A cancellation reason is required', code: 'reason_required' });
      return;
    }
    // Reverse the stock-out if — and only if — one actually happened. Cancelling
    // from 'pending' has nothing to undo; cancelling from 'in_transit' must put
    // the goods back at source, which is what previously never happened and left
    // the stock moved under a record that said cancelled.
    if (from === 'in_transit') {
      await applyProductStockIn(lines, transfer.from_branch_id, req.userId, 'transfer_in',
        `Transfer ${transfer.transfer_number} CANCELLED — returned to source`);
      // Returning the goods restores the source's on-hand, so any alert raised
      // there while the stock was in transit can clear too (register A75).
      void resolveStockNotifications(
        req.businessId, transfer.from_branch_id, lines.map((l: { product_id: string }) => l.product_id),
      );
    }
    patch.cancelled_by  = req.userId;
    patch.cancelled_at  = now;
    patch.cancel_reason = String(reason).trim();
  }

  const { data, error } = await supabase.from('stock_transfers')
    .update(patch).eq('id', transfer.id).eq('business_id', req.businessId).select().single();
  if (error) { sendError(res, error); return; }
  res.json(data);
  } catch (err) {
    sendError(res, err as Error);
  }
});

// =============================================================================
// A564: ANOTHER BRANCH'S STOCK, AND ASKING THAT BRANCH FOR AN ITEM
// =============================================================================
//
// Owner, 2026-10-22: "add a feature where employees can search if items are in an inventory of another branch and the
// manager can request for them".
//
// GET  /other-branches?q=… | ?product_id=…   how much each OTHER branch of the business holds of the matching tracked
//      products — the branch, the quantity, when the level last changed. inventory.view (the catalogue gives it to every
//      selling role: cashier, waiter, supervisor, manager). Quantities only — never a cost. Capped (lookupLimit), no
//      polling: asked when someone searches. An item a count at that branch is counting shows "being counted" to anyone
//      who may not change stock (A394, as the branch's own stock screens).
// A request (one product) is inventory.transfer — a manager asks FOR their own branch, and accepts or declines only
// what is asked OF their own branch; the owner and a partner of every branch act for any branch. Accepting creates an
// ordinary transfer (insertTransfer) and despatches it through the transfer's own despatch edge (despatchStock) — no
// second way for stock to move. The asking branch receives it as any transfer (PATCH /transfers/:id/status).

type RequestRow = {
  id: string; business_id: string; from_branch_id: string; to_branch_id: string; product_id: string; quantity: number;
  sent_quantity: number | null; note: string | null; status: string; requested_by: string | null; requested_by_name: string | null;
  requested_at: string; decided_by: string | null; decided_by_name: string | null; decided_at: string | null;
  decline_reason: string | null; transfer_id: string | null;
};
const REQUEST_COLUMNS = 'id, business_id, from_branch_id, to_branch_id, product_id, quantity, sent_quantity, note, status, '
  + 'requested_by, requested_by_name, requested_at, decided_by, decided_by_name, decided_at, decline_reason, transfer_id';
type Req = Parameters<typeof branchScope>[0];
/** A582: rows from OR to the filter's branches (a transfer, a request) — the rows are filtered again after the read. */
function fromOrTo<Q>(q: Q, f: BranchFilter): Q {
  if (f.kind === 'all') return q;
  const v = f.kind === 'one' ? `eq.${f.id}` : `in.(${f.ids.join(',')})`;
  return (q as any).or(`from_branch_id.${v},to_branch_id.${v}`);
}

router.get('/other-branches', requirePermission('inventory.view'), async (req, res) => {
  // A person's own branch; the owner's (or a partner's) picked branch, or null — every branch is "another" then.
  // A582: "All my branches" — "other" is from one branch: pick one of yours first.
  if (oneBranchOnly(req, res, 'Pick one of your branches to check the others.')) return;
  const own = branchScope(req);
  // A494: a non-owner with no branch sees nothing (they are not "every branch").
  if (own === NO_BRANCH) { res.status(403).json({ error: 'You are not signed in at a branch.', code: 'NO_BRANCH' }); return; }
  const productId = typeof req.query.product_id === 'string' ? req.query.product_id.trim() : '';
  const q = searchTerm(req.query.q);
  if (!productId && q.length < SEARCH_MIN) {
    res.status(400).json({ error: `Type at least ${SEARCH_MIN} letters of the item.`, code: 'SEARCH_TOO_SHORT' }); return;
  }
  const limit = lookupLimit(req.query.limit);
  // Explicit columns: a cost never leaves here (the router's strip is the second lock).
  let pq = supabase.from('products').select('id, name, sold_by')
    .eq('business_id', req.businessId).eq('status', 'active').eq('track_stock', true)
    .order('name', { ascending: true }).limit(limit + 1);
  pq = productId ? pq.eq('id', productId) : pq.ilike('name', `%${q}%`);
  const { data: found, error: pErr } = await pq;
  if (pErr) { sendError(res, pErr); return; }
  const products = ((found ?? []) as Array<{ id: string; name: string; sold_by: string | null }>).slice(0, limit);
  const truncated = (found ?? []).length > limit;

  const { data: allBranches, error: bErr } = await supabase.from('branches').select('id, name, status')
    .eq('business_id', req.businessId).order('name', { ascending: true });
  if (bErr) { sendError(res, bErr); return; }
  // A582: a partner of some branches checks THEIR other branches only — a branch not theirs is someone else's shop (its
  // name and its stock never reach them). Managers and staff keep A564's every other branch; the owner as before.
  const reach = (b: { id: string }) => (!(req.webPartner && !req.allBranches) || (req.partnerBranches ?? []).includes(b.id))
    && !req.pausedBranches?.has(b.id);   // A612: a paused branch's stock is nobody's to see
  const others = ((allBranches ?? []) as Array<{ id: string; name: string; status: string | null }>)
    .filter((b) => b.id !== own && b.status !== 'inactive' && reach(b));

  const levels = new Map<string, { quantity: number; qty_pieces: number | null; updated_at: string | null }>();
  if (products.length && others.length) {
    const { data: rows, error: lErr } = await supabase.from('stock_levels')
      .select('product_id, branch_id, quantity, qty_pieces, updated_at')
      .in('product_id', products.map((p) => p.id)).in('branch_id', others.map((b) => b.id));
    if (lErr) { sendError(res, lErr); return; }
    for (const r of (rows ?? []) as Array<{ product_id: string; branch_id: string; quantity: number; qty_pieces: number | null; updated_at: string | null }>) {
      levels.set(`${r.product_id}|${r.branch_id}`, { quantity: Number(r.quantity) || 0, qty_pieces: r.qty_pieces == null ? null : Number(r.qty_pieces), updated_at: r.updated_at ?? null });
    }
  }
  // A394: the blind count at each of those branches.
  const hidden = new Map<string, Set<string>>();
  if (products.length) for (const b of others) hidden.set(b.id, await hiddenWhileCounting(req, b.id));

  res.json({
    branch_id: own,
    truncated,
    products: products.map((p) => ({
      product_id: p.id, name: p.name, sold_by: p.sold_by ?? null,
      branches: others.map((b) => {
        const l = levels.get(`${p.id}|${b.id}`);
        if (hidden.get(b.id)?.has(`p:${p.id}`)) return { branch_id: b.id, branch_name: b.name, quantity: null, qty_pieces: null, updated_at: null, counting: true };
        return { branch_id: b.id, branch_name: b.name, quantity: l?.quantity ?? 0, qty_pieces: p.sold_by === 'piece' ? (l?.qty_pieces ?? 0) : null,
          updated_at: l?.updated_at ?? null, counting: false };
      }),
    })),
  });
});

/** Names for the list: each request's two branches and its product. */
async function describeRequests(rows: RequestRow[]) {
  if (!rows.length) return [];
  const branchIds = [...new Set(rows.flatMap((r) => [r.from_branch_id, r.to_branch_id]))];
  const branches = await chunkIn<{ id: string; name: string }>('branches', 'id', branchIds, (q) => q.select('id, name'));
  const products = await chunkIn<{ id: string; name: string }>('products', 'id', [...new Set(rows.map((r) => r.product_id))], (q) => q.select('id, name'));
  const bn = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const pn = new Map((products ?? []).map((p) => [p.id, p.name]));
  return rows.map((r) => ({ ...r, quantity: Number(r.quantity), sent_quantity: r.sent_quantity == null ? null : Number(r.sent_quantity),
    from_branch_name: bn.get(r.from_branch_id) ?? 'Unknown', to_branch_name: bn.get(r.to_branch_id) ?? 'Unknown', product_name: pn.get(r.product_id) ?? 'Item' }));
}

// The requests to and from the caller's branch (the owner: the branch picked, or every branch), newest first.
router.get('/requests', requirePermission('inventory.transfer'), async (req, res) => {
  const bf = branchFilter(req);   // A582: a partner's set — the requests to and from any of their branches
  if (bf.kind === 'set') {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    let query = supabase.from('stock_transfer_requests').select(REQUEST_COLUMNS)
      .eq('business_id', req.businessId).order('requested_at', { ascending: false }).limit(limit);
    if (status) query = query.eq('status', status);
    query = fromOrTo(query, bf);
    const { data, error } = await query;
    if (error) { sendError(res, error); return; }
    const rows = ((data ?? []) as unknown as RequestRow[]).filter((r) => bf.ids.includes(r.from_branch_id) || bf.ids.includes(r.to_branch_id));
    const incoming = rows.filter((r) => r.status === 'requested' && bf.ids.includes(r.from_branch_id)).length;
    res.json({ branch_id: null, incoming_open: incoming, requests: await describeRequests(rows) });
    return;
  }
  const own = branchScope(req);
  if (own === NO_BRANCH) { res.json({ branch_id: null, incoming_open: 0, requests: [] }); return; }
  const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  let query = supabase.from('stock_transfer_requests').select(REQUEST_COLUMNS)
    .eq('business_id', req.businessId).order('requested_at', { ascending: false }).limit(limit);
  if (status) query = query.eq('status', status);
  if (own) query = query.or(`from_branch_id.eq.${own},to_branch_id.eq.${own}`);
  const { data, error } = await query;
  if (error) { sendError(res, error); return; }
  const rows = ((data ?? []) as unknown as RequestRow[]).filter((r) => !own || r.from_branch_id === own || r.to_branch_id === own);
  const incoming = rows.filter((r) => r.status === 'requested' && (!own || r.from_branch_id === own)).length;
  res.json({ branch_id: own, incoming_open: incoming, requests: await describeRequests(rows) });
});

// The badge: requests waiting for the caller's branch to answer (0 for anyone who does not handle transfers).
router.get('/requests/count', async (req, res) => {
  const bf = branchFilter(req);   // A582: a partner's set — waiting at any of their branches
  const own = branchScope(req);
  if (!can(req, 'inventory.transfer') || (own === NO_BRANCH && bf.kind !== 'set')) { res.json({ incoming: 0 }); return; }
  let query = supabase.from('stock_transfer_requests').select('id', { count: 'exact', head: true })
    .eq('business_id', req.businessId).eq('status', 'requested');
  if (bf.kind === 'set') query = byBranch(query, bf, 'from_branch_id');
  else if (own) query = query.eq('from_branch_id', own);
  const { count, error } = await query;
  if (error) { res.json({ incoming: 0 }); return; }
  res.json({ incoming: Number(count) || 0 });
});

// Ask another branch for an item — for the caller's OWN branch (the owner / a partner of every branch: any branch).
router.post('/requests', requirePermission('inventory.transfer'), async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const to = (typeof body.to_branch_id === 'string' && body.to_branch_id) || req.branchId || null;
  const from = typeof body.from_branch_id === 'string' ? body.from_branch_id : '';
  const productId = typeof body.product_id === 'string' ? body.product_id : '';
  if (!to) { res.status(400).json({ error: 'Choose the branch the stock is for.', code: 'TO_BRANCH_REQUIRED' }); return; }
  if (!from || !productId) { res.status(400).json({ error: 'from_branch_id and product_id are required' }); return; }
  if (!assertBranchAccess(req, to)) {
    res.status(403).json({ error: 'You can ask for stock only for your own branch.', code: 'NOT_YOUR_BRANCH' }); return;
  }
  if (from === to) { res.status(400).json({ error: 'Ask another branch — this is the branch the stock is for.', code: 'SAME_BRANCH' }); return; }
  if (!(await branchOfBusiness(req.businessId, to)) || !(await branchOfBusiness(req.businessId, from))) {
    res.status(404).json({ error: 'Branch not found in this business' }); return;
  }
  const quantity = requestQuantity(body.quantity);
  if (quantity === null) { res.status(400).json({ error: 'Ask for a quantity above 0.', code: 'INVALID_QUANTITY' }); return; }
  const { data: product } = await supabase.from('products').select('id, status')
    .eq('id', productId).eq('business_id', req.businessId).maybeSingle();
  if (!product) { res.status(404).json({ error: 'Product not found' }); return; }
  const { data: open } = await supabase.from('stock_transfer_requests').select('id')
    .eq('business_id', req.businessId).eq('from_branch_id', from).eq('to_branch_id', to).eq('product_id', productId)
    .eq('status', 'requested').limit(1);
  if ((open ?? []).length) {
    res.status(409).json({ error: 'This branch already asked them for this item — wait for their answer, or cancel it first.', code: 'ALREADY_REQUESTED' });
    return;
  }
  const who = await actor(req);
  const { data, error } = await supabase.from('stock_transfer_requests').insert({
    business_id: req.businessId, from_branch_id: from, to_branch_id: to, product_id: productId, quantity,
    note: cleanNote(body.note), status: 'requested', requested_by: who.id, requested_by_name: who.name,
    requested_at: new Date().toISOString(),
  }).select(REQUEST_COLUMNS).single();
  if (error) { sendError(res, error); return; }
  res.status(201).json((await describeRequests([data as unknown as RequestRow]))[0]);
});

/** One request of this business, or a 404 answered. */
async function requestOf(req: Req, res: Response): Promise<RequestRow | null> {
  const { data, error } = await supabase.from('stock_transfer_requests').select(REQUEST_COLUMNS)
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (error) { sendError(res, error); return null; }
  if (!data) { res.status(404).json({ error: 'Request not found' }); return null; }
  return data as unknown as RequestRow;
}

/** Waiting → `status`, only while still waiting (two managers answering at once: one wins, the other gets 409). */
async function decide(r: RequestRow, status: string, patch: Record<string, unknown>): Promise<RequestRow | null> {
  const { data } = await supabase.from('stock_transfer_requests').update({ status, ...patch })
    .eq('id', r.id).eq('business_id', r.business_id).eq('status', 'requested').select(REQUEST_COLUMNS);
  return ((data ?? []) as unknown as RequestRow[])[0] ?? null;
}

for (const step of ['accept', 'decline', 'cancel'] as const) {
  router.post(`/requests/:id/${step}`, requirePermission('inventory.transfer'), async (req, res) => {
    try {
      const r = await requestOf(req, res);
      if (!r) return;
      if (!assertBranchAccess(req, actingBranch(step, r))) {
        res.status(403).json(step === 'cancel'
          ? { error: 'Only the branch that asked can cancel this request.', code: 'NOT_REQUESTER' }
          : { error: 'Only the branch that was asked can answer this request.', code: 'NOT_SENDER' });
        return;
      }
      if (r.status !== 'requested') { res.status(409).json({ error: decidedMessage(r.status), code: 'ALREADY_DECIDED', status: r.status }); return; }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const who = await actor(req);
      const now = new Date().toISOString();
      const by = { decided_by: who.id, decided_by_name: who.name, decided_at: now };

      if (step === 'decline') {
        const reason = cleanNote(body.reason);
        if (!reason) { res.status(400).json({ error: 'Say why it is declined.', code: 'REASON_REQUIRED' }); return; }
        const done = await decide(r, nextStatus(step), { ...by, decline_reason: reason });
        if (!done) { res.status(409).json({ error: decidedMessage('other'), code: 'ALREADY_DECIDED' }); return; }
        res.json((await describeRequests([done]))[0]);
        return;
      }
      if (step === 'cancel') {
        const done = await decide(r, nextStatus(step), by);
        if (!done) { res.status(409).json({ error: decidedMessage('other'), code: 'ALREADY_DECIDED' }); return; }
        res.json((await describeRequests([done]))[0]);
        return;
      }

      // Accept and send: what the sender sends — what was asked unless they change it (owner, 2026-10-22: fewer or more
      // than asked; both are kept: quantity = asked, sent_quantity = sent) — and only what it holds.
      const sent = body.quantity === undefined || body.quantity === null || body.quantity === '' ? Number(r.quantity) : requestQuantity(body.quantity);
      if (sent === null) {
        res.status(400).json({ error: 'Send a quantity above 0.', code: 'INVALID_QUANTITY' }); return;
      }
      const { data: level } = await supabase.from('stock_levels').select('quantity')
        .eq('product_id', r.product_id).eq('branch_id', r.from_branch_id).maybeSingle();
      const onHand = Number((level as { quantity?: number } | null)?.quantity ?? 0);
      if (onHand < sent) {
        res.status(409).json({ error: `This branch holds ${onHand} — send that or less, or decline.`, code: 'NOT_ENOUGH_STOCK', on_hand: onHand }); return;
      }
      const claimed = await decide(r, nextStatus(step), { ...by, sent_quantity: sent });
      if (!claimed) { res.status(409).json({ error: decidedMessage('other'), code: 'ALREADY_DECIDED' }); return; }

      // The existing transfer flow: created pending (insertTransfer), then despatched (despatchStock) — the stock leaves
      // this branch now and arrives when the asking branch receives the transfer.
      let transfer: Awaited<ReturnType<typeof insertTransfer>>;
      try {
        const asked = r.note ? `: ${r.note}` : '';
        transfer = await insertTransfer(req.businessId, r.from_branch_id, r.to_branch_id,
          `Asked for by ${r.requested_by_name ?? 'the other branch'}${asked}`, [{ product_id: r.product_id, quantity: sent }], req.userId);
      } catch (e) {
        // Nothing moved: the request waits again.
        await supabase.from('stock_transfer_requests').update({ status: 'requested', decided_by: null, decided_by_name: null, decided_at: null, sent_quantity: null })
          .eq('id', r.id).eq('business_id', r.business_id);
        sendError(res, e as Error);
        return;
      }
      await supabase.from('stock_transfer_requests').update({ transfer_id: transfer.id }).eq('id', r.id).eq('business_id', r.business_id);
      let despatched = true;
      try {
        const edge = await despatchStock(transfer, [{ product_id: r.product_id, quantity: sent }], req.userId, now);
        const { error: uErr } = await supabase.from('stock_transfers').update({ status: 'in_transit', updated_at: now, ...edge })
          .eq('id', transfer.id).eq('business_id', req.businessId);
        if (uErr) throw uErr;
      } catch {
        despatched = false;   // the transfer stays "not sent yet" — Despatch it from Transfers
      }
      const [row] = await describeRequests([{ ...claimed, transfer_id: transfer.id }]);
      res.json({ ...row, transfer: { id: transfer.id, transfer_number: transfer.transfer_number, status: despatched ? 'in_transit' : 'pending' },
        ...(despatched ? {} : { warning: 'The transfer was created but not despatched — Despatch it from Transfers.' }) });
    } catch (err) {
      sendError(res, err as Error);
    }
  });
}

export default router;
