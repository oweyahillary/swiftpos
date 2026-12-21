/**
 * The menu's names in the business's second language — what a menu write stores (multilingual phase 3, migration 215,
 * docs/SCOPE-MULTILINGUAL.md §5.4).
 *
 * Products (set meals and fuel grades are products), categories, variant groups and options, modifier groups and options
 * each take an optional `name_second`. The owner or their reviewer types it — ZapTill never machine-translates a menu.
 *
 *   not sent          the row's name_second is left as it is (every write from before phase 3, a POS, an import)
 *   null / blank      cleared — the English name is used. Always allowed, so a business can tidy up after the switch goes off
 *   typed             stored cleaned (@zaptill/core/itemNames cleanNameSecond) — only while ZapTill's 'multilingual'
 *                     switch is on (owner, 2026-12-20: "leave it as a feature on the admin panel i can switch it on or off")
 */
import { cleanNameSecond, NAME_SECOND_MAX } from '@zaptill/core/itemNames';
import { secondNameCell } from '@zaptill/core/menuImportNames';
import { MULTILINGUAL_FEATURE } from '@zaptill/core/languages';
import { businessPosFeatures } from './posFeatureFlags';
import { supabase } from './supabase';

export type NameSecondPatch = { name_second?: string | null };
type Refusal = { ok: false; status: 400 | 403; error: string; code: string };
export type NameSecondWrite = { ok: true; patch: NameSecondPatch } | Refusal;

const TEXT_ONLY: Refusal = { ok: false, status: 400, error: 'The name in the second language is text.', code: 'INVALID_VALUE' };
const TOO_LONG: Refusal = { ok: false, status: 400, error: `The name in the second language is at most ${NAME_SECOND_MAX} characters.`, code: 'INVALID_VALUE' };
const SWITCHED_OFF: Refusal = { ok: false, status: 403, error: 'Languages are not switched on for this business — ask ZapTill support.', code: 'ADMIN_ONLY_FEATURE' };

/** What each of `bodies` stores for name_second — the admin portal's switch read once, and only when a name is typed. */
export async function nameSecondWrites(businessId: string | undefined | null, bodies: unknown[]): Promise<{ ok: true; patches: NameSecondPatch[] } | Refusal> {
  let on: boolean | undefined;
  const patches: NameSecondPatch[] = [];
  for (const body of bodies) {
    const b = (body ?? {}) as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(b, 'name_second') || b.name_second === undefined) { patches.push({}); continue; }
    const raw = b.name_second;
    if (raw !== null && typeof raw !== 'string') return TEXT_ONLY;
    if (typeof raw === 'string' && raw.replace(/\s+/g, ' ').trim().length > NAME_SECOND_MAX) return TOO_LONG;
    const clean = cleanNameSecond(raw);
    if (clean !== null) {
      on ??= (await businessPosFeatures(businessId))[MULTILINGUAL_FEATURE as 'multilingual'] === true;
      if (!on) return SWITCHED_OFF;
    }
    patches.push({ name_second: clean });
  }
  return { ok: true, patches };
}

/** What a write of `body` stores for name_second: `patch` is spread into the insert/update (empty = not sent). */
export async function nameSecondWrite(businessId: string | undefined | null, body: unknown): Promise<NameSecondWrite> {
  const w = await nameSecondWrites(businessId, [body]);
  return 'patches' in w ? { ok: true, patch: w.patches[0] } : w;
}

/**
 * Multilingual round 2 (R2.1): a spreadsheet column of second-language names (one cell per row) → what each row stores:
 * undefined = leave it alone (blank), null = clear it (DELETE), else the cleaned name. The same checks as an editor's
 * write — refused as a whole while ZapTill's switch is off, or when a name is too long.
 */
export async function importSecondNameValues(businessId: string | undefined | null, cells: unknown[]):
    Promise<{ ok: true; values: Array<string | null | undefined> } | Refusal> {
  const parsed = cells.map(secondNameCell);
  const w = await nameSecondWrites(businessId, parsed.map((v) => (v === undefined ? {} : { name_second: v })));
  if ('status' in w) return w;
  return { ok: true, values: w.patches.map((p) => ('name_second' in p ? p.name_second : undefined)) };
}

type Res = { status: (n: number) => { json: (b: unknown) => unknown } };

/** Express glue: answers the refusal and returns null, or returns the patch to spread. */
export async function nameSecondPatchOr(res: Res, businessId: string | undefined | null, body: unknown): Promise<NameSecondPatch | null> {
  const w = await nameSecondWrite(businessId, body);
  if ('status' in w) { res.status(w.status).json({ error: w.error, code: w.code }); return null; }
  return w.patch;
}

/** Express glue for a list (a group's options): answers the refusal and returns null, or one patch per item. */
export async function nameSecondPatchesOr(res: Res, businessId: string | undefined | null, bodies: unknown[]): Promise<NameSecondPatch[] | null> {
  const w = await nameSecondWrites(businessId, bodies);
  if ('status' in w) { res.status(w.status).json({ error: w.error, code: w.code }); return null; }
  return w.patches;
}

// ── A change of the business's second language (multilingual round 2, R2.2, migration 216) ───────────────────────────

/** How many menu entries carry a second-language name (menus, categories, products, choice groups and options). */
export async function countMenuSecondNames(businessId: string): Promise<number> {
  const { data, error } = await supabase.rpc('count_menu_second_names', { p_business: businessId });
  if (error) throw error;
  return Number(data) || 0;
}

/** Clears them all in one statement (the owner confirmed a change of second language). Returns how many were cleared. */
export async function clearMenuSecondNames(businessId: string): Promise<number> {
  const { data, error } = await supabase.rpc('clear_menu_second_names', { p_business: businessId });
  if (error) throw error;
  return Number(data) || 0;
}

// ── An order's names in the second language (a reprint, the order panel) ─────────────────────────────────────────────

type OrderItemRow = {
  product_id?: string | null;
  product_name?: string;
  order_item_variants?: Array<Record<string, unknown>>;
  order_item_modifiers?: Array<Record<string, unknown>>;
  [k: string]: unknown;
};

/**
 * Adds the menu's second-language names to an order read (GET /api/orders/:id): `product_name_second` on each item,
 * `option_name_second` on each variant and modifier row — found by the item's product and the option's English name
 * (an order keeps English names only). Only for a business whose 'multilingual' switch is on; a name not found (a
 * product since deleted or renamed) stays English. Whole rows are read (`*`), so this never fails on a database migration
 * 215 has not reached — the names are simply absent there. Fail-soft: a read error leaves the order as it was.
 */
export async function addOrderSecondNames(items: OrderItemRow[] | null | undefined): Promise<void> {
  const productIds = [...new Set((items ?? []).map((it) => it.product_id).filter((id): id is string => !!id))];
  if (!productIds.length) return;
  try {
    const [{ data: products }, { data: vgroups }, { data: mgroups }] = await Promise.all([
      supabase.from('products').select('*').in('id', productIds),
      supabase.from('variant_groups').select('*, variant_options(*)').in('product_id', productIds),
      supabase.from('modifier_groups').select('*, modifier_options(*)').in('product_id', productIds),
    ]);
    const productSecond = new Map<string, string>();
    for (const p of (products ?? []) as Array<{ id: string; name_second?: string | null }>) {
      const s = cleanNameSecond(p.name_second);
      if (s) productSecond.set(p.id, s);
    }
    /** product id → English option name → its second name. */
    const optionsOf = (groups: unknown, key: 'variant_options' | 'modifier_options') => {
      const m = new Map<string, Map<string, string>>();
      for (const g of (groups ?? []) as Array<Record<string, any>>) {
        for (const o of (g[key] ?? []) as Array<{ name?: string; name_second?: string | null }>) {
          const s = cleanNameSecond(o.name_second);
          if (!s || !o.name) continue;
          const byName = m.get(g.product_id) ?? new Map<string, string>();
          if (!byName.has(o.name)) byName.set(o.name, s);
          m.set(g.product_id, byName);
        }
      }
      return m;
    };
    const variantSecond = optionsOf(vgroups, 'variant_options');
    const modifierSecond = optionsOf(mgroups, 'modifier_options');
    const optionName = (row: Record<string, unknown>, ...keys: string[]) =>
      keys.map((k) => row[k]).find((v): v is string => typeof v === 'string' && v !== '') ?? '';

    for (const it of items ?? []) {
      const pid = it.product_id ?? '';
      const own = productSecond.get(pid);
      if (own) it.product_name_second = own;
      for (const v of it.order_item_variants ?? []) {
        const s = variantSecond.get(pid)?.get(optionName(v, 'variant_option_name', 'option_name', 'name'));
        if (s) v.option_name_second = s;
      }
      for (const m of it.order_item_modifiers ?? []) {
        const s = modifierSecond.get(pid)?.get(optionName(m, 'modifier_option_name', 'option_name', 'name'));
        if (s) m.option_name_second = s;
      }
    }
  } catch { /* the order reads in English */ }
}
