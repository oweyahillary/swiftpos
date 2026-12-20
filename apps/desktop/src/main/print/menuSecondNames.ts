/**
 * The menu's names in the business's second language, for one cart line about to print (multilingual phase 3,
 * docs/SCOPE-MULTILINGUAL.md §5.4).
 *
 * The till keeps each menu entry's `name_second` (migration 215, pulled by syncEngine). A sale carries English names
 * only, so the print bridge reads the second names here, from this POS's own copy of the menu — offline like everything
 * else on the till. A choice is found by its id when the sale screen sent one, and by its English name within the
 * product's own groups when it did not (a reprint rebuilt from the till's records). Nothing found = English.
 *
 * Fail-soft: any read error leaves the line as it was — a printout never fails over a translation.
 */
import { getLocalDb } from '../localDb';
import { secondNameOf } from '@zaptill/core/itemNames';

/** A cart line as the print bridge receives it, in the shape this reads and fills. */
export interface SecondNamedLine {
  product: { id: string; name: string; name_second?: string | null };
  selectedVariants?: Array<{ optionId?: string; optionName?: string; optionNameSecond?: string | null }>;
  selectedModifiers?: Array<{ optionId?: string; name?: string; optionName?: string; optionNameSecond?: string | null }>;
  comboComponents?: Array<{ product_id?: string; name: string; name_second?: string | null }>;
}

type Row = { name_second?: string | null } | undefined;

/** The line with every second-language name the menu holds for it. */
export function withSecondNames<L extends SecondNamedLine>(line: L): L {
  try {
    const db = getLocalDb();
    const one = (sql: string, ...args: unknown[]) => secondNameOf((db.prepare(sql).get(...args) as Row) ?? {});
    const productId = line.product.id;

    const variant = (v: { optionId?: string; optionName?: string }) =>
      (v.optionId ? one(`SELECT name_second FROM variant_options WHERE id = ?`, v.optionId) : null)
      ?? (v.optionName ? one(`SELECT vo.name_second FROM variant_options vo JOIN variant_groups vg ON vg.id = vo.variant_group_id
            WHERE vg.product_id = ? AND vo.name = ? LIMIT 1`, productId, v.optionName) : null);
    const modifier = (m: { optionId?: string; name?: string; optionName?: string }) => {
      const name = (m.name ?? m.optionName ?? '').trim();
      return (m.optionId ? one(`SELECT name_second FROM modifier_options WHERE id = ?`, m.optionId) : null)
        ?? (name ? one(`SELECT mo.name_second FROM modifier_options mo JOIN modifier_groups mg ON mg.id = mo.modifier_group_id
              WHERE mg.product_id = ? AND mo.name = ? LIMIT 1`, productId, name) : null);
    };
    const component = (c: { product_id?: string; name: string }) =>
      (c.product_id ? one(`SELECT name_second FROM products WHERE id = ?`, c.product_id) : null)
      ?? one(`SELECT name_second FROM combo_items WHERE combo_id = ? AND name = ? LIMIT 1`, productId, c.name);

    return {
      ...line,
      product: { ...line.product, name_second: secondNameOf(line.product) ?? one(`SELECT name_second FROM products WHERE id = ?`, productId) },
      ...(line.selectedVariants ? { selectedVariants: line.selectedVariants.map((v) => ({ ...v, optionNameSecond: v.optionNameSecond?.trim() || variant(v) })) } : {}),
      ...(line.selectedModifiers ? { selectedModifiers: line.selectedModifiers.map((m) => ({ ...m, optionNameSecond: m.optionNameSecond?.trim() || modifier(m) })) } : {}),
      ...(line.comboComponents ? { comboComponents: line.comboComponents.map((c) => ({ ...c, name_second: secondNameOf(c) ?? component(c) })) } : {}),
    };
  } catch {
    return line;
  }
}
