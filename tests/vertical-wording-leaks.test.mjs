// Cross-vertical wording leaks (2026-12-16) — owner: "no hotel wording should be found in any business and vice versa".
//
// A573 gives each business type its own words (packages/core businessTerms / analyticsTerms). This suite pins the
// surfaces that USED to show a food-service word to a shop (or a shop word to a restaurant) and now thread the type:
// the product pages and owner-phone, Reports (Menu Matrix / Food Cost / Voids), Analytics class hints, the printed
// Daily Sales Report (Covers / APC), the note modals (kitchen ticket), the catalogue combos (Set Meals), till wastage
// reasons, the print-station screens (kitchen kind / cooked), and the offer-kind examples.
//
//   node tests/vertical-wording-leaks.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-16):
//   - ProductsPhone status back to a bare 'on the menu'            → "owner-phone status is on sale for a shop" fails
//   - ReportsPage food_cost gate back to !isPetrol                 → "Food Cost tab is food-service only" fails
//   - MatrixTab heading back to the literal 'Menu Matrix'          → "the matrix report is named per type" fails
//   - dailySalesReport Covers/APC un-gated                         → "the printed DSR gates Covers / APC" fails
//   - NoteModal help back to a bare 'kitchen ticket'               → "the note modal names the order ticket" fails
//   - MenuWorkbench combo labels back to the literal 'Combos'      → "the catalogue reads Set Meals for a restaurant" fails
//   - StationsPanel kitchen <option> un-gated                      → "the print-station kind is food-gated" fails
//   - offer KINDS back to a module const with burgers for shops    → "offer examples are neutral for a shop" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (n, fn) => { try { fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };
const has = (src, re, msg) => assert.ok(re.test(src), msg);
const lacks = (src, re, msg) => assert.ok(!re.test(src), msg);

// ── packages/core: the shop override for QR ordering (no "table") ───────────────────────────────────────────────────
ok('core: a shop reads QR ordering "at the counter", never "table or counter"', () => {
  const bt = read('packages/core/src/businessTerms.ts');
  has(bt, /'settings\.integrations':\s*\{\s*description:\s*'QR ordering: customers order from their phone at the counter'/,
    'shopPermissionWords must override settings.integrations to drop "table"');
  // the frozen catalogue (SPLIT_PARENT_WORDS) keeps "table or counter" for food — remapped at display time only.
  has(bt, /SPLIT_PARENT_WORDS[\s\S]*'settings\.integrations':\s*\{[^}]*at the table or counter/,
    'the frozen catalogue still carries "table or counter" (food reads it)');
});

// ── packages/core: the matrix report is named per type ──────────────────────────────────────────────────────────────
ok('core: the performance matrix is "Product performance matrix" for a shop, "Menu engineering matrix" for food', () => {
  const at = read('packages/core/src/analyticsTerms.ts');
  has(at, /matrix:\s*'Menu engineering matrix'/, 'food matrix name');
  has(at, /matrix:\s*'Product performance matrix'/, 'shop matrix name');
});

// ── dashboard products ──────────────────────────────────────────────────────────────────────────────────────────────
ok('products: Generate-barcodes help says "their products" for a shop, not "the menu"', () => {
  const s = read('apps/dashboard/src/pages/products/GenerateBarcodes.tsx');
  has(s, /refresh their \{terms\.catalogue\.toLowerCase\(\)\}/, 'threads terms.catalogue');
  lacks(s, /refresh the menu/, 'the bare "refresh the menu" is gone');
});
ok('products: owner-phone status is "on sale" / "off sale" for a shop', () => {
  const s = read('apps/dashboard/src/pages/products/ProductsPhone.tsx');
  has(s, /isFood \? 'on the menu' : 'on sale'/, 'status line threads isFood');
  has(s, /isFood \? 'Take off the menu' : 'Take off sale'/, 'toggle label threads isFood');
});
ok('products: per-branch line and cost help thread the type', () => {
  const s = read('apps/dashboard/src/pages/products/ProductsPage.tsx');
  has(s, /isFood \? 'On every branch’s menu\.' : 'On sale at every branch\.'/, 'per-branch availability');
  has(s, /COGS and the \{aw\.matrix\}/, 'cost help names the matrix per type');
});

// ── dashboard reports ───────────────────────────────────────────────────────────────────────────────────────────────
ok('reports: Food Cost tab is food-service only; the matrix is named per type', () => {
  const s = read('apps/dashboard/src/pages/ReportsPage.tsx');
  has(s, /t\.id === 'food_cost'\)\s*return foodService/, 'food_cost tab gated by isFoodService');
  has(s, /tab === 'food_cost'\s*&&\s*foodService/, 'food_cost body guarded too');
  has(s, /t\.id === 'matrix' \? \{ \.\.\.t, label: aw\.matrix \}/, 'matrix tab label is aw.matrix');
  has(s, /<h2[^>]*>\{aw\.matrix\}<\/h2>/, 'matrix heading is aw.matrix');
  has(s, /report=\{aw\.matrix\}/, 'matrix Excel sheet is aw.matrix');
});
ok('reports: the Voids price column reads "Catalogue price" for a shop', () => {
  const s = read('apps/dashboard/src/pages/ReportsPage.tsx');
  has(s, /\{terms\.catalogueGroup\} price/, 'the column header threads catalogueGroup');
  has(s, /\$\{terms\.catalogueGroup\} price/, 'the detail-row label threads catalogueGroup');
  has(s, /the \{terms\.catalogueGroup\.toLowerCase\(\)\} price was different/, 'the prose threads catalogueGroup');
});
ok('reports: the owner-phone Matrix row title follows the per-type label', () => {
  const s = read('apps/dashboard/src/pages/reports/ReportsPhone.tsx');
  has(s, /id === 'matrix' \? \{ \.\.\.base, title: label \}/, 'phone matrix title uses the passed label');
});

// ── dashboard analytics ─────────────────────────────────────────────────────────────────────────────────────────────
ok('analytics: the Plowhorse / No-cost hints drop recipes and portions for a shop', () => {
  const s = read('apps/dashboard/src/pages/analytics/AnalyticsPage.tsx');
  has(s, /function classMeta\(food: boolean\)/, 'CLASS_META is a function of food');
  has(s, /check what you pay for it/, 'shop plowhorse hint');
  has(s, /'Set a cost to see its margin\.'/, 'shop no-cost hint');
  has(s, /food=\{isFoodService\(businessType\)\}/, 'MenuSection is told the type');
});

// ── desktop printed report ──────────────────────────────────────────────────────────────────────────────────────────
ok('daily sales report: Covers and APC are printed for food-service only', () => {
  const s = read('apps/desktop/src/main/dailySalesReport.ts');
  has(s, /const food = isFoodService\(cfg\?\.business_type\)/, 'reads the type');
  has(s, /put\(food\s*\n?\s*\?\s*\[/, 'the hourly total row branches on food');
  has(s, /if \(food\) \{[\s\S]*Total Covers[\s\S]*Total APC/, 'Covers / APC in the Grand Total are gated');
});

// ── POS note modals ─────────────────────────────────────────────────────────────────────────────────────────────────
for (const f of ['apps/dashboard/src/pages/pos/NoteModal.tsx', 'apps/desktop/src/renderer/components/NoteModal.tsx']) {
  ok(`note modal (${f.includes('desktop') ? 'desktop' : 'web'}): names the order ticket for a shop`, () => {
    const s = read(f);
    has(s, /food \? w\('printsKitchen'\) : w\('printsOrder'\)/, 'ticket word threads food');   // multilingual 2b: the dialogs word list
    has(read('packages/core/src/words/dialogs.ts'), /printsOrder: 'Prints on the order ticket and the receipt/, 'a shop\'s words name the order ticket');
    lacks(s, /Prints on the kitchen ticket and the receipt\. A note/, 'the bare "kitchen ticket" help line is gone');
  });
}
ok('POS screens pass food to the note modal', () => {
  has(read('apps/dashboard/src/pages/pos/CashierScreen.tsx'), /<NoteModal[\s\S]*?food=\{words\.food\}/, 'web POS');
  has(read('apps/desktop/src/renderer/pages/POSPage.tsx'), /<NoteModal[\s\S]*?food=\{words\.food\}/, 'desktop POS');
});

// ── desktop catalogue: Set Meals (reverse leak) + kitchen help ──────────────────────────────────────────────────────
ok('catalogue: a restaurant reads "Set Meals", a shop "Combos" (threaded, not hardcoded)', () => {
  const s = read('apps/desktop/src/renderer/pages/MenuWorkbench.tsx');
  has(s, /label: terms\.combos/, 'type filter label threads combos');
  has(s, /\{terms\.combo\.toLowerCase\(\)\}/, 'the row badge threads combo');
  has(s, /No \{terms\.combos\.toLowerCase\(\)\} yet — a \{terms\.combo\.toLowerCase\(\)\}/, 'the empty state threads combo');
  has(s, /food \? 'kitchen and packing tickets' : 'the packing ticket'/, 'the description help threads food');
});

// ── desktop till wastage ────────────────────────────────────────────────────────────────────────────────────────────
ok('wastage: "Kitchen mistake" / "Staff meal" are offered to food-service only', () => {
  const s = read('apps/desktop/src/renderer/components/TillWastage.tsx');
  has(s, /FOOD_ONLY_REASONS = new Set\(\['kitchen_mistake', 'staff_meal'\]\)/, 'the food-only set');
  has(s, /isFoodService\(businessType\) \? REASONS : REASONS\.filter/, 'the dropdown filters for a shop');
});

// ── print stations: kitchen kind / cooked wording gated ─────────────────────────────────────────────────────────────
ok('print stations (desktop): the kitchen kind and "cooked" wording are food-gated', () => {
  const s = read('apps/desktop/src/renderer/components/StationsPanel.tsx');
  has(s, /\{food && <option value="kitchen">Kitchen<\/option>\}/, 'kitchen kind option gated');
  has(s, /kindLabel\(st\.kind, food\)/, 'the station badge is type-aware');
  has(s, /food[\s\S]{0,120}cooked ones to Kitchen[\s\S]{0,200}:\s*'Creates Packing and POS/, 'the seed prose is type-aware');
});
ok('print stations (web): the kitchen kind is food-gated; the intro drops "menu categories"', () => {
  const s = read('apps/dashboard/src/pages/settings/StationsPage.tsx');
  has(s, /\{isFood && <option value="kitchen">Kitchen<\/option>\}/, 'kitchen kind option gated');
  has(s, /isFood \? ' menu categories' : ' categories'/, 'the intro threads the type');
});
ok('printers (web): station types are type-aware; "Catalogue → Categories" for a shop', () => {
  const s = read('apps/dashboard/src/pages/settings/PrintersPage.tsx');
  has(s, /const stationTypes = \(food: boolean\)/, 'STATION_TYPES is a function of food');
  has(s, /stationTypes\(isFood\)/, 'called with the type');
  has(s, /add categories in \{terms\.catalogueGroup\} → Categories first/, 'the empty state threads catalogueGroup');
  has(s, /isFood \? 'kitchen' : 'station'/, 'the subtitle threads the type');
});

// ── catalogue import (desktop): kitchen-routing prose is food-only ──────────────────────────────────────────────────
ok('import: the cooked-to-order / kitchen column prose shows for food-service only', () => {
  const s = read('apps/desktop/src/renderer/pages/ManageTabs.tsx');
  has(s, /\{terms\.food && <>, <span className="font-mono">kitchen<\/span><\/>\}/, 'the kitchen column mention is gated');
  has(s, /\{terms\.food && <>\{' '\}[\s\S]*cooked-to-order/, 'the cooked-to-order paragraph is gated');
});

// ── offers: neutral examples for shops, not burgers / pizza ─────────────────────────────────────────────────────────
for (const f of ['apps/dashboard/src/pages/OffersPage.tsx', 'apps/desktop/src/renderer/screens/OffersScreen.tsx']) {
  ok(`offers (${f.includes('desktop') ? 'desktop' : 'web'}): offer examples are neutral for a shop`, () => {
    const s = read(f);
    has(s, /const offerKinds = \(food: boolean\)/, 'KINDS is a function of food');
    has(s, /label: 'Bundle'/, 'a shop reads "Bundle", not "Meal deal"');
    has(s, /cooking oil at 450 instead of 520/, 'a shop reads a shop example, not pizza');
  });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
