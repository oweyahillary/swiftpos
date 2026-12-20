/**
 * routes/combos.ts
 * Combo / Set Meal builder
 *
 * A combo is a product with is_combo=true. Its items are stored in combo_items.
 *
 * GET  /api/combos              — list all combos for business
 * POST /api/combos              — create combo + items
 * GET  /api/combos/:id          — get combo with items
 * PATCH /api/combos/:id         — update name/price/status
 * PUT  /api/combos/:id/items    — replace all items
 * DELETE /api/combos/:id        — delete combo
 */

import { Router } from 'express';
import { sendError } from '../lib/sendError';
import { safeRouter } from '../middleware/asyncHandler';
import { supabase }    from '../lib/supabase';
import { requireAuth } from '../middleware/auth';
import { requirePermission, can } from '../middleware/rbac';
import { idsOfBusiness } from '../lib/branchGuard';   // A494
import { nameSecondPatchOr } from '../lib/menuSecondNames';   // multilingual phase 3
import { stripCostsUnlessAllowed } from '../lib/costAccess';   // A490: a combo read is the product's whole row (COMBO_READ)

/**
 * A combo as the menu screens read it: the product's whole row (`*` — so its name_second, migration 215, comes along on a
 * database that has it, and nothing fails on one that does not yet) and its parts, each with its own second name.
 */
const COMBO_READ = `*,
      combo_items!combo_id (
        id, quantity, sort_order,
        product:product_id ( * )
      )`;

/** A494: every product a combo contains (and its category) must be this business's. null when they are. */
async function foreignComboIds(businessId: string, items: unknown, categoryId?: unknown): Promise<string | null> {
  if (!Array.isArray(items)) return 'items must be a list';
  const ids = items.map((i: any) => i?.product_id);
  if (ids.some((x) => typeof x !== 'string' || !x)) return 'Every item needs a product';
  if (!(await idsOfBusiness('products', businessId, ids))) return "An item is not in this business's catalogue";
  if (categoryId && !(await idsOfBusiness('categories', businessId, [String(categoryId)]))) return "That category is not this business's";
  return null;
}

const router = safeRouter();
router.use(requireAuth);
// A490: the whole rows carry cost_price — not sent to someone who may not see costs (as the products router).
router.use(stripCostsUnlessAllowed());

// ── List all combos ───────────────────────────────────────────────────────────

router.get('/', async (req, res) => {
  const { data, error } = await supabase
    .from('products')
    .select(COMBO_READ)
    .eq('business_id', req.businessId)
    .eq('is_combo', true)
    .order('name');

  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// ── Get single combo ──────────────────────────────────────────────────────────

router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('products')
    .select(COMBO_READ)
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .eq('is_combo', true)
    .single();

  if (error || !data) { res.status(404).json({ error: 'Combo not found' }); return; }
  res.json(data);
});

// ── Create combo ──────────────────────────────────────────────────────────────

router.post('/', requirePermission('menu.edit'), async (req, res) => {
  const { name, description, combo_price, category_id, items = [] } = req.body;

  if (!name?.trim())  { res.status(400).json({ error: 'name is required' }); return; }
  if (!combo_price || Number(combo_price) <= 0) {
    res.status(400).json({ error: 'combo_price is required' }); return;
  }
  const foreign = await foreignComboIds(req.businessId, items, category_id);   // A494
  if (foreign) { res.status(400).json({ error: foreign }); return; }
  const second = await nameSecondPatchOr(res, req.businessId, req.body);   // multilingual phase 3
  if (!second) return;

  // Create the product record with is_combo=true
  const { data: product, error: pErr } = await supabase
    .from('products')
    .insert({
      business_id:  req.businessId,
      name:         name.trim(),
      ...second,
      description:  description?.trim() || null,
      // Was `price:` — a column products.ts never writes and the till never
      // reads. Either the insert failed outright or base_price defaulted to 0
      // and the combo sold for nothing. base_price is the canonical column.
      base_price:   Number(combo_price),
      combo_price:  Number(combo_price),
      is_combo:     true,
      category_id:  category_id || null,
      status:       'active',
    })
    .select('id')
    .single();

  if (pErr) { sendError(res, pErr); return; }

  // Insert combo items
  if (items.length > 0) {
    const { error: iErr } = await supabase
      .from('combo_items')
      .insert(
        items.map((item: { product_id: string; quantity?: number }, i: number) => ({
          combo_id:   product.id,
          product_id: item.product_id,
          quantity:   item.quantity ?? 1,
          sort_order: i,
        }))
      );
    if (iErr) { sendError(res, iErr); return; }
  }

  // Return full combo
  const { data: full } = await supabase
    .from('products')
    .select(COMBO_READ)
    .eq('id', product.id)
    .single();

  res.status(201).json(full);
});

// ── Update combo ──────────────────────────────────────────────────────────────

router.patch('/:id', requirePermission('menu.edit'), async (req, res) => {
  const { name, description, combo_price, status } = req.body;
  // A494: the combo's price is a selling price — menu.prices, as a product's (a combo is a product). Sent unchanged
  // (the form sends the whole combo) it needs nothing; it may never be zero or negative.
  if (combo_price !== undefined) {
    const p = Number(combo_price);
    if (combo_price === null || combo_price === '' || !Number.isFinite(p) || p <= 0) { res.status(400).json({ error: 'combo_price must be more than 0' }); return; }
    const { data: cur } = await supabase.from('products').select('combo_price, base_price')
      .eq('id', req.params.id).eq('business_id', req.businessId).eq('is_combo', true).maybeSingle();
    if (!cur) { res.status(404).json({ error: 'Combo not found' }); return; }
    const was = Number((cur as any).combo_price ?? (cur as any).base_price);
    if (was !== p && !can(req, 'menu.prices')) { res.status(403).json({ error: 'Forbidden', detail: 'Missing permission: menu.prices' }); return; }
  }
  const second = await nameSecondPatchOr(res, req.businessId, req.body);   // multilingual phase 3
  if (!second) return;
  const updates: Record<string, unknown> = { ...second };
  if (name        !== undefined) { updates.name = name.trim(); }
  if (description !== undefined) { updates.description = description; }
  // base_price is what the till sells from; combo_price is kept in step.
  if (combo_price !== undefined) { updates.combo_price = Number(combo_price); updates.base_price = Number(combo_price); }
  if (status      !== undefined) { updates.status = status; }

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .eq('is_combo', true)
    .select('*')
    .single();

  if (error || !data) { res.status(404).json({ error: 'Combo not found' }); return; }
  res.json(data);
});

// ── Replace all items ─────────────────────────────────────────────────────────

router.put('/:id/items', requirePermission('menu.edit'), async (req, res) => {
  const { items = [] } = req.body;

  // Verify ownership
  const { data: product } = await supabase
    .from('products')
    .select('id')
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .eq('is_combo', true)
    .single();

  if (!product) { res.status(404).json({ error: 'Combo not found' }); return; }
  const foreign = await foreignComboIds(req.businessId, items);   // A494: before anything is deleted
  if (foreign) { res.status(400).json({ error: foreign }); return; }

  await supabase.from('combo_items').delete().eq('combo_id', req.params.id);

  if (items.length > 0) {
    await supabase.from('combo_items').insert(
      items.map((item: { product_id: string; quantity?: number }, i: number) => ({
        combo_id:   req.params.id,
        product_id: item.product_id,
        quantity:   item.quantity ?? 1,
        sort_order: i,
      }))
    );
  }

  const { data: full } = await supabase
    .from('products')
    .select(`id, name, combo_price, status,
      combo_items!combo_id(id, quantity, sort_order, product:product_id(id, name, base_price))`)
    .eq('id', req.params.id)
    .single();

  res.json(full);
});

// ── Delete combo ──────────────────────────────────────────────────────────────

// A595 (docs/PERMISSIONS-AUDIT.md F24): deleting is its own part of menu.edit (menu.delete — migration 176 gave it to every
// holder of menu.edit).
router.delete('/:id', requirePermission('menu.delete'), async (req, res) => {
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .eq('is_combo', true);

  if (error) { sendError(res, error); return; }
  res.status(204).send();
});

export default router;
