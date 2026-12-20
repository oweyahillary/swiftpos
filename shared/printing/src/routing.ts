/**
 * routing — station routing + unit expansion, shared by desktop and web.
 *
 * Lifted VERBATIM from the desktop's `main/escposBridge.ts` (the proven,
 * field-tested logic) with the ONLY change being that the two SQLite reads inside
 * `stationsForCategory` become a plain `CategoryRouting` argument. Desktop builds
 * that argument from its local DB; the web builds it from the API. Same code, one
 * copy — so a kitchen ticket routes identically on both (A249, print-parity Ph2).
 *
 * Pure and browser-safe (no Node/SQLite/Electron imports), so the web can bundle
 * it exactly as it bundles the renderer.
 */
import type { OrderUnit, UnitAttribute, StationConfig } from './types';

const toCents = (v: unknown): number => Math.round((Number(v) || 0) * 100);

/** The station ids that actually exist on this terminal, grouped by kind. */
export interface StationIds { kitchen: string[]; dispatch: string[] }

/**
 * The routing tables `stationsForCategory` used to read from SQLite, passed in
 * instead. `byCategory[categoryId]` = the station ids the business configured for
 * that category (from `category_stations`); `kitchenCategories` = the set of
 * category ids whose `categories.is_kitchen` is true (the fallback).
 */
export interface CategoryRouting {
  byCategory: Record<string, string[]>;
  kitchenCategories: Set<string>;
}

/**
 * A cart line in the minimal shape routing needs (desktop and web both map to this). The `…second` fields (multilingual
 * phase 3) are the menu's names in the business's second language, when the owner typed them: toUnits carries them onto
 * the units (OrderUnit.nameSecond, UnitAttribute.optionSecond) so a printout in that language can say them. Absent = English.
 */
export interface RoutableLine {
  product: {
    id: string;
    name: string;
    name_second?: string | null;
    category_id?: string | null;
    description?: string | null;
  };
  selectedVariants?: Array<{ groupName?: string; optionName?: string; optionNameSecond?: string | null }>;
  // The web sends { name }, the till's VariantModal { optionName } — A555: both are read, or a till's extras never printed.
  selectedModifiers?: Array<{ name?: string; optionName?: string; optionNameSecond?: string | null; price?: number }>;
  comboComponents?: Array<{
    name: string;
    name_second?: string | null;
    quantity: number;
    is_kitchen?: boolean;
    category_id?: string | null;
  }>;
}

/** A second-language name as a unit carries it: trimmed, or nothing — so an English-only menu builds the same units. */
function secondField<K extends 'nameSecond' | 'optionSecond'>(field: K, raw: string | null | undefined): Partial<Record<K, string>> {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (s ? { [field]: s } : {}) as Partial<Record<K, string>>;
}

export function idsByKind(stations: StationConfig[]): StationIds {
  return {
    kitchen:  stations.filter(s => s.kind === 'kitchen').map(s => s.id),
    dispatch: stations.filter(s => s.kind === 'dispatch').map(s => s.id),
  };
}

/**
 * Which stations a line belongs to. Reads the configured routing; keeps only ids
 * that exist on this terminal; falls back to is_kitchen when nothing is
 * configured — identical to the desktop's SQLite version, data supplied instead.
 */
export function stationsForCategory(
  categoryId: string | null | undefined,
  ids: StationIds,
  routing: CategoryRouting,
): string[] {
  const all = [...ids.kitchen, ...ids.dispatch];
  if (!categoryId) return ids.dispatch;

  const configured = (routing.byCategory[categoryId] ?? []).filter(id => all.includes(id));
  if (configured.length) return configured;

  return routing.kitchenCategories.has(categoryId) ? ids.kitchen : ids.dispatch;
}

/** Last-resort composition read out of a product's own description. Verbatim. */
export function describeFromText(text: string | null | undefined): string[] {
  if (!text) return [];
  const raw = text.trim();
  if (!raw || raw.length > 200) return [];

  const SEPARATORS = [/\r?\n/, /\s*[•·]\s*/, /\s+\+\s+/, /\s*,\s*/, /\s*\/\s*/];

  for (const sep of SEPARATORS) {
    const parts = raw.split(sep).map(t => t.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    if (parts.length > 12) continue;

    const looksLikeItems = parts.every(t =>
      t.length <= 40 && t.split(/\s+/).length <= 6 && !/[.;:!?]$/.test(t));
    if (!looksLikeItems) continue;

    return parts;
  }
  return [];
}

/** Whole-word / phrase, case-insensitive exclusion match. Verbatim. */
export function isExcludedFromKitchen(name: string, exclusions: string[]): boolean {
  if (!name) return false;
  const hay = name.toLowerCase();
  return exclusions.some(term => {
    const t = term.trim().toLowerCase();
    if (!t) return false;
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, 'i').test(hay);
  });
}

/**
 * A276 (2026-09-28): drinks never print on the KITCHEN ticket — the owner's field rule (04 Aug 2026: "sauces and soft
 * drinks NEVER appear on the KITCHEN ticket; they always appear on the dispatcher/packing ticket"), applied to WHOLE
 * lines, not only to a line's units.
 *
 * Found reading the live path (not a bench guess): both the till (escposBridge.printSale) and the web
 * (printRouted.ts) stripped kitchen stations from excluded UNITS only. A plain line — a standalone soda has no units —
 * routes by its own `stationIds`, so a soda in a category flagged for the kitchen (or mapped to the kitchen station)
 * printed there whatever the exclusions said. And those paths applied only the owner's typed terms (Printers →
 * Exclusions), never the built-in rule, which lived in the till's prose-note filter alone.
 *
 * The built-in list here is the DRINKS part of that rule. Sauces and dips are deliberately NOT applied to whole lines:
 * cooked dishes are named after their sauce ("Wings in BBQ Sauce"), and taking one of those off the kitchen ticket is
 * far worse than a stray soda. The owner's own terms apply to lines and units alike, as before for units.
 */
export const KITCHEN_DRINK_TERMS: readonly string[] = [
  'soda', 'sodas', 'soft drink', 'soft drinks', 'drink', 'drinks', 'juice', 'juices', 'water',
  'coke', 'fanta', 'sprite', 'krest', 'stoney', 'minute maid',
];

/** The terms that keep a line or unit off the kitchen: the built-in drinks plus the owner's exclusions. */
export function kitchenExclusionTerms(ownerTerms: string[] = []): string[] {
  return [...KITCHEN_DRINK_TERMS, ...ownerTerms];
}

/**
 * A358 (2026-09-28): an item that IS a sauce or dip — its name ends in "sauce(s)" / "dip(s)": "BBQ Sauce", "Honey
 * Mustard Sauce", "Garlic Dip" — never goes to the kitchen (owner, on v0.6.18: "sauces still print in kitchen printer";
 * B Foods sells them as their own items in a "Sauces" category). A dish named after its sauce stays: "Wings in BBQ
 * Sauce", "Chicken with Pepper Sauce" contain "in" / "with" before it, and a cooked dish must never leave the kitchen
 * ticket — that is why sauces are not a plain word rule like the drinks.
 */
export function isStandaloneSauce(name: string): boolean {
  const n = String(name ?? '').trim();
  if (!/(^|[^a-z0-9])(sauces?|dips?)$/i.test(n)) return false;
  return !/(^|[^a-z0-9])(in|with)([^a-z0-9])/i.test(n);
}

/**
 * `stationIds` without the kitchen stations when `name` is excluded from the kitchen (a drink or an owner term — the
 * `terms` — or a standalone sauce/dip); unchanged otherwise.
 */
export function stripKitchenIfExcluded(name: string, stationIds: string[], ids: StationIds, terms: string[]): string[] {
  return isExcludedFromKitchen(name, terms) || isStandaloneSauce(name)
    ? stationIds.filter(id => !ids.kitchen.includes(id))
    : stationIds;
}

/**
 * Expand a cart line into printable units. Verbatim from escposBridge.toUnits,
 * with `stationsForCategory` taking `routing` instead of reading SQLite.
 */
export function toUnits(
  line: RoutableLine,
  ids: StationIds,
  lineStationIds: string[],
  routing: CategoryRouting,
): OrderUnit[] {
  const lineProductId = line.product.id;
  const lineName = line.product.name;
  const units: OrderUnit[] = [];

  for (const c of line.comboComponents ?? []) {
    units.push({
      productId:  c.name,
      name:       c.name,
      ...secondField('nameSecond', c.name_second),
      quantity:   c.quantity,
      portions:   1,
      priceDelta: 0,
      chosen:     false,
      attributes: [],
      stationIds: c.category_id
        ? stationsForCategory(c.category_id, ids, routing)
        : (c.is_kitchen ? ids.kitchen : ids.dispatch),
    });
  }

  const realComponents = units.length;   // A556: a combo's own components, not parts guessed from the description
  if (units.length === 0) {
    for (const part of describeFromText(line.product.description)) {
      units.push({
        productId:  part,
        name:       part,
        quantity:   1,
        portions:   1,
        priceDelta: 0,
        chosen:     false,
        attributes: [],
        stationIds: lineStationIds,
      });
    }
  }

  const attrs: UnitAttribute[] = (line.selectedVariants ?? [])
    .filter(v => v.optionName)
    .map(v => ({
      group:      v.groupName ?? '',
      option:     v.optionName as string,
      ...secondField('optionSecond', v.optionNameSecond),
      count:      1,
      priceDelta: 0,
    }));
  if (attrs.length) {
    // A556: the variant is the PRODUCT's choice. On a combo it goes on the first component (the cook sees which piece);
    // on a product whose parts come from its description ("Crispy fillet, lettuce, house sauce") it is the product's own
    // unit — before, it landed on "Crispy fillet" and printed "Crispy fillet  Spicy" under the burger.
    if (realComponents) {
      units[0].attributes = attrs;
      units[0].chosen = true;
    } else {
      units.push({
        productId:  lineProductId,
        name:       lineName,
        ...secondField('nameSecond', line.product.name_second),
        quantity:   1,
        portions:   1,
        priceDelta: 0,
        chosen:     true,
        attributes: attrs,
        stationIds: lineStationIds,
      });
    }
  }

  // A559 (owner, after testing 1.0.20: "yes let it print in the kitchen receipt too"): an extra goes where its LINE goes
  // (the kitchen, for a kitchen dish; a combo's, where the combo line routes) AND to dispatch, so the cook sees "Extra
  // Cheese" under the dish and the packer still does. It was dispatch only. Marked `modifier`: it decorates its dish and
  // never makes a line print on a ticket by itself (render.ts) — an excluded line (a soda) keeps its extras off the kitchen.
  const modifierStationIds = [...lineStationIds, ...ids.dispatch.filter(id => !lineStationIds.includes(id))];
  for (const m of line.selectedModifiers ?? []) {
    const modName = (m.name ?? m.optionName ?? '').trim();
    if (!modName) continue;
    units.push({
      productId:  modName,
      name:       modName,
      ...secondField('nameSecond', m.optionNameSecond),
      quantity:   1,
      portions:   1,
      priceDelta: toCents(m.price ?? 0),
      chosen:     true,
      attributes: [],
      stationIds: modifierStationIds,
      modifier:   true,
    });
  }

  return units;
}
