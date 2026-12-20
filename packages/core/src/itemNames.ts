/**
 * Menu names in the business's second language (multilingual phase 3).
 *
 * Products, categories, modifier groups and options, variants and set meals each carry an optional `name_second`:
 * the name the owner (or their reviewer) typed in the business's second language. It is never machine-translated.
 * When it is empty the English name is used, so a half-translated menu still reads everywhere.
 *
 * Pure: shared by the cloud, the dashboard, the web POS, the desktop POS and the printouts.
 */

/** Anything with a name and, maybe, a second-language name. */
export interface NamedRow { name: string; name_second?: string | null }

/** The longest second-language name the cloud accepts (the English name's own limit is per entity). */
export const NAME_SECOND_MAX = 120;

/** A typed second-language name, cleaned: trimmed, inner runs of spaces folded; empty → null. */
export function cleanNameSecond(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, NAME_SECOND_MAX) : null;
}

/** The second-language name when it is wanted and typed; otherwise the English name. */
export function itemName(row: NamedRow, useSecond: boolean): string {
  const second = typeof row.name_second === 'string' ? row.name_second.trim() : '';
  return useSecond && second ? second : row.name;
}

/** The second-language name only (or null): for "both" printouts and screens that show it under the English name. */
export function secondNameOf(row: { name_second?: string | null }): string | null {
  const second = typeof row.name_second === 'string' ? row.name_second.trim() : '';
  return second || null;
}
