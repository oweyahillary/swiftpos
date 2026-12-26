/**
 * office/catalogue — the back office's catalogue area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Products, Menus, Categories, Combos, Labels, Stock, Inventory, Ingredients, Purchase orders, Suppliers, Transfers, Counts, Wastage, Expiry (web) and the desktop's Menu, Stock, Wastage, Transfers, Other branches, Labels.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.catalogue.<screen>', {…})`,
 * listed in CATALOGUE_SETS below. Arabic and Kiswahili in messages/office/catalogue.{ar,sw}.ts, typed by CatalogueKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { CATALOGUE_BRANCHES_WORDS } from './branches';
import { CATALOGUE_BULK_WORDS } from './bulk';
import { CATALOGUE_COMBOS_WORDS } from './combos';
import { CATALOGUE_COUNTS_WORDS } from './counts';
import { CATALOGUE_EXPIRY_WORDS } from './expiry';
import { CATALOGUE_INGREDIENTS_WORDS } from './ingredients';
import { CATALOGUE_INVENTORY_WORDS } from './inventory';
import { CATALOGUE_LABELS_WORDS } from './labels';
import { CATALOGUE_MANAGE_WORDS } from './manage';
import { CATALOGUE_MENUS_WORDS } from './menus';
import { CATALOGUE_PRODUCTS_WORDS } from './products';
import { CATALOGUE_PURCHASES_WORDS } from './purchases';
import { CATALOGUE_QRMENU_WORDS } from './qrmenu';
import { CATALOGUE_RECIPE_WORDS } from './recipe';
import { CATALOGUE_SUPPLIERS_WORDS } from './suppliers';
import { CATALOGUE_TRANSFERS_WORDS } from './transfers';
import { CATALOGUE_WASTAGE_WORDS } from './wastage';
import { CATALOGUE_WORKBENCH_WORDS } from './workbench';
import { CATALOGUE_HOURS_WORDS } from './hours';
import { CATALOGUE_NUMBERING_WORDS } from './numbering';

export const CATALOGUE_SETS = [
  CATALOGUE_BRANCHES_WORDS,
  CATALOGUE_BULK_WORDS,
  CATALOGUE_COMBOS_WORDS,
  CATALOGUE_COUNTS_WORDS,
  CATALOGUE_EXPIRY_WORDS,
  CATALOGUE_INGREDIENTS_WORDS,
  CATALOGUE_INVENTORY_WORDS,
  CATALOGUE_LABELS_WORDS,
  CATALOGUE_MANAGE_WORDS,
  CATALOGUE_MENUS_WORDS,
  CATALOGUE_PRODUCTS_WORDS,
  CATALOGUE_PURCHASES_WORDS,
  CATALOGUE_QRMENU_WORDS,
  CATALOGUE_RECIPE_WORDS,
  CATALOGUE_SUPPLIERS_WORDS,
  CATALOGUE_TRANSFERS_WORDS,
  CATALOGUE_WASTAGE_WORDS,
  CATALOGUE_WORKBENCH_WORDS,
  CATALOGUE_HOURS_WORDS,
  CATALOGUE_NUMBERING_WORDS,
] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write it. */
export type CatalogueKey = KeysOf<(typeof CATALOGUE_SETS)[number]>;
